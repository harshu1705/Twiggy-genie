// Commerce flow against a real (in-process) Postgres, seeded with the REAL dataset.
// Needs `npm run db:generate` once (creates ./drizzle) and data/restaurants.json + data/dishes.json.
import { beforeAll, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { carts, dishes, orderConfirmations, restaurants, users } from "@/db/schema";
import { evalTokenSchema } from "@/domain/profile";
import { parseOrThrow } from "@/domain/validation";
import { seedDatabase } from "@/seed/seed";
import { buildSeed, EXPECTED_DATASET } from "@/seed/transform";
import { authenticate, createEvalUser, updateProfile, type UserRow } from "@/services/auth";
import { addToCart, viewCart } from "@/services/cart";
import { menuForUser, searchForUser } from "@/services/catalog";
import type { CommerceDeps } from "@/services/loaders";
import { cancelOrder, listOrders, placeOrder, previewOrder, trackOrder } from "@/services/orders";
import { createTestDb, depsFor } from "./helpers";

const haveData = existsSync("data/restaurants.json") && existsSync("data/dishes.json");
const T0 = new Date("2026-12-25T10:00:00Z");

const rejects = async (p: Promise<unknown>, code: string) => {
  try { await p; } catch (e) { expect((e as { code?: string }).code).toBe(code); return e as { code: string; message: string; details?: Record<string, unknown> }; }
  throw new Error(`expected rejection ${code}`);
};
const add = (d: CommerceDeps, u: UserRow, dishId: string, quantity = 1, extra: object = {}) =>
  addToCart(d, u, { dishId, quantity, mode: "add", replaceCart: false, ...extra });

(haveData ? describe : describe.skip)("commerce services (real SQL, real dataset)", () => {
  let db: Db;
  let clock = { t: T0 };
  const deps = (): CommerceDeps => ({ db, now: () => clock.t, stageSeconds: 20 });
  let allDishes: Array<typeof dishes.$inferSelect> = [];
  let allRest: Array<typeof restaurants.$inferSelect> = [];

  const newUser = async (profile: object = {}) => {
    const { token } = await createEvalUser(depsFor(db), parseOrThrow(evalTokenSchema, { city: "Bengaluru", ...profile }));
    return authenticate(depsFor(db), `Bearer ${token}`);
  };
  /** first open restaurant in the city that has a dish matching the predicate */
  const pick = (city: string, pred: (d: typeof dishes.$inferSelect) => boolean, skip = 0) => {
    const open = allRest.filter((r) => r.city === city && r.isOpen);
    const found = allDishes.filter((d) => open.some((r) => r.id === d.restaurantId) && pred(d));
    return found[skip];
  };

  beforeAll(async () => {
    db = await createTestDb();
    const seed = buildSeed(JSON.parse(readFileSync("data/restaurants.json", "utf8")), JSON.parse(readFileSync("data/dishes.json", "utf8")), EXPECTED_DATASET);
    await seedDatabase(db, seed);
    allDishes = await db.select().from(dishes);
    allRest = await db.select().from(restaurants);
  });
  const reset = () => { clock = { t: T0 }; };

  it("search shows only dishes that are safe for a veg, peanut-allergic user [GRD-02, GRD-03]", async () => {
    const u = await newUser({ diet: "veg", allergens: ["peanut"] });
    const out = await searchForUser(deps(), u, { limit: 20 });
    expect(out.restaurants.length > 0).toBe(true);
    const byId = new Map(allDishes.map((d) => [d.id, d]));
    for (const r of out.restaurants) for (const m of r.top_matches) {
      const d = byId.get(m.dish_id)!;
      expect(d.vegType).toBe("veg");
      expect(d.allergens.includes("peanut")).toBe(false);
    }
  });

  it("get_menu marks unsafe dishes with reasons and 404s on an unknown restaurant", async () => {
    const u = await newUser({ diet: "jain", allergens: ["dairy"] });
    const r = allRest.find((x) => x.city === "Bengaluru")!;
    const menu = await menuForUser(deps(), u, r.id);
    expect(menu.dishes.length).toBe(25);
    for (const d of menu.dishes) {
      if (!d.safe_for_you) expect(d.unsafe_reasons.length > 0).toBe(true);
      if (d.safe_for_you) { expect(d.jain_friendly).toBe(true); expect(d.allergens.includes("dairy")).toBe(false); }
    }
    await rejects(menuForUser(deps(), u, "R999"), "NOT_FOUND");
  });

  it("adds a safe dish; refuses an allergen dish and leaves the cart untouched [GRD-02, CART-04]", async () => {
    reset();
    const u = await newUser({ diet: "nonveg", allergens: ["peanut"] });
    const good = pick("Bengaluru", (d) => !d.allergens.includes("peanut"))!;
    const bad = allDishes.find((d) => d.restaurantId === good.restaurantId && d.allergens.includes("peanut")) ?? pick("Bengaluru", (d) => d.allergens.includes("peanut"))!;
    const c1 = await add(deps(), u, good.id, 2);
    expect(c1.items[0]).toMatchObject({ dish_id: good.id, quantity: 2 });
    const e = await rejects(add(deps(), u, bad.id), "ALLERGEN_CONFLICT");
    expect(e.message).toMatch(/peanut/);
    const after = await viewCart(deps(), u);
    expect(after.items.length).toBe(1);
    expect(after.subtotal).toBe(good.price * 2);
  });

  it("a stated allergen ('no peanuts') is remembered even when that add is refused [GRD-04]", async () => {
    const u = await newUser({ diet: "nonveg", allergens: [] });
    const nutty = pick("Bengaluru", (d) => d.allergens.includes("peanut"))!;
    await rejects(add(deps(), u, nutty.id, 1, { excludeAllergens: ["peanuts"] }), "ALLERGEN_CONFLICT");
    expect((await viewCart(deps(), u)).exclusions).toEqual(["peanut"]);
    const out = await searchForUser(deps(), u, { limit: 20 });
    const byId = new Map(allDishes.map((d) => [d.id, d]));
    for (const r of out.restaurants) for (const m of r.top_matches) expect(byId.get(m.dish_id)!.allergens.includes("peanut")).toBe(false);
  });

  it("refuses dishes from a closed restaurant [CAT-04, GRD-07]", async () => {
    const u = await newUser({ diet: "nonveg" });
    const closed = allRest.find((r) => !r.isOpen)!;
    const dish = allDishes.find((d) => d.restaurantId === closed.id)!;
    await rejects(add(deps(), u, dish.id), "RESTAURANT_CLOSED");
    await rejects(add(deps(), u, "D9999"), "DISH_NOT_FOUND");
  });

  it("one restaurant per cart; replace_cart swaps it; set mode edits and removes [CART-01, CART-03]", async () => {
    const u = await newUser({ diet: "nonveg" });
    const a = pick("Bengaluru", () => true)!;
    const b = pick("Bengaluru", (d) => d.restaurantId !== a.restaurantId)!;
    await add(deps(), u, a.id);
    const e = await rejects(add(deps(), u, b.id), "CART_RESTAURANT_MISMATCH");
    expect(e.details?.current_restaurant_id).toBe(a.restaurantId);
    const swapped = await add(deps(), u, b.id, 1, { replaceCart: true });
    expect(swapped.items.map((i) => i.dish_id)).toEqual([b.id]);
    const two = await addToCart(deps(), u, { dishId: b.id, quantity: 2, mode: "set", replaceCart: false });
    expect(two.items[0].quantity).toBe(2);
    const empty = await addToCart(deps(), u, { dishId: b.id, quantity: 0, mode: "set", replaceCart: false });
    expect(empty.items).toEqual([]);
    expect(empty.restaurant).toBe(null);
  });

  it("preview -> place: order is PLACED, cart emptied, address from profile [ORD-01, ORD-06]", async () => {
    reset();
    const u = await newUser({ diet: "veg", allergens: ["peanut"] });
    const d = pick("Bengaluru", (x) => x.vegType === "veg" && !x.allergens.includes("peanut"))!;
    await add(deps(), u, d.id, 2);
    const p = await previewOrder(deps(), u);
    expect(p.confirmation_id).toMatch(/^cnf_/);
    expect(p.total).toBe(d.price * 2);
    expect(p.address).toBe("Twiggy delivery address, Bengaluru");
    const o = await placeOrder(deps(), u, { confirmationId: p.confirmation_id });
    expect(o.status).toBe("PLACED");
    expect(o.total).toBe(p.total);
    expect(o.address).toBe(p.address);
    expect((await viewCart(deps(), u)).items).toEqual([]);
    expect((await listOrders(deps(), u)).length).toBe(1);
  });

  it("place_order never works without a valid, current, own confirmation id; a replay creates no second order [MCP-04, ORD-03]", async () => {
    reset();
    const a = await newUser({ diet: "nonveg" });
    const b = await newUser({ diet: "nonveg" });
    const d = pick("Bengaluru", () => true)!;
    await add(deps(), a, d.id);
    await rejects(placeOrder(deps(), a, { confirmationId: "cnf_neverissued00000000000" }), "CONFIRMATION_INVALID");
    const p = await previewOrder(deps(), a);
    const foreign = await rejects(placeOrder(deps(), b, { confirmationId: p.confirmation_id }), "CONFIRMATION_INVALID");
    const unknown = await rejects(placeOrder(deps(), b, { confirmationId: "cnf_neverissued00000000000" }), "CONFIRMATION_INVALID");
    expect(foreign.message).toBe(unknown.message);
    const o = await placeOrder(deps(), a, { confirmationId: p.confirmation_id });
    const replay = await rejects(placeOrder(deps(), a, { confirmationId: p.confirmation_id }), "CONFIRMATION_ALREADY_USED");
    expect(replay.details?.existing_order_id).toBe(o.order_id);
    expect((await listOrders(deps(), a)).length).toBe(1);
  });

  it("changing the cart after the preview makes the confirmation stale [E12]", async () => {
    reset();
    const u = await newUser({ diet: "nonveg" });
    const d = pick("Bengaluru", () => true)!;
    await add(deps(), u, d.id);
    const p = await previewOrder(deps(), u);
    await add(deps(), u, d.id); // quantity 2 now
    await rejects(placeOrder(deps(), u, { confirmationId: p.confirmation_id }), "CONFIRMATION_STALE");
    const p2 = await previewOrder(deps(), u);
    await rejects(placeOrder(deps(), u, { confirmationId: p.confirmation_id }), "CONFIRMATION_INVALID"); // superseded
    expect((await placeOrder(deps(), u, { confirmationId: p2.confirmation_id })).total).toBe(d.price * 2);
  });

  it("a confirmation expires after 5 minutes [E13]", async () => {
    reset();
    const u = await newUser({ diet: "nonveg" });
    await add(deps(), u, pick("Bengaluru", () => true)!.id);
    const p = await previewOrder(deps(), u);
    clock = { t: new Date(T0.getTime() + 5 * 60 * 1000 + 1000) };
    await rejects(placeOrder(deps(), u, { confirmationId: p.confirmation_id }), "CONFIRMATION_EXPIRED");
  });

  it("orders above ₹2000 need the explicit second confirmation flag [ORD-02]", async () => {
    reset();
    const u = await newUser({ diet: "nonveg" });
    const d = pick("Bengaluru", (x) => x.price >= 250)!;
    await add(deps(), u, d.id, Math.ceil(2001 / d.price));
    const p = await previewOrder(deps(), u);
    expect(p.total > 2000).toBe(true);
    expect(p.requires_extra_confirmation).toBe(true);
    await rejects(placeOrder(deps(), u, { confirmationId: p.confirmation_id }), "HIGH_VALUE_CONFIRMATION_REQUIRED");
    expect((await placeOrder(deps(), u, { confirmationId: p.confirmation_id, highValueConfirmed: true })).status).toBe("PLACED");
  });

  it("two parallel place_order calls produce exactly one order [E15]", async () => {
    reset();
    const u = await newUser({ diet: "nonveg" });
    await add(deps(), u, pick("Bengaluru", () => true)!.id);
    const p = await previewOrder(deps(), u);
    const results = await Promise.allSettled([placeOrder(deps(), u, { confirmationId: p.confirmation_id }), placeOrder(deps(), u, { confirmationId: p.confirmation_id })]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect((await listOrders(deps(), u)).length).toBe(1);
  });

  it("an allergen added to the profile after the item went in blocks the preview [CART-06, E23]", async () => {
    const u = await newUser({ diet: "nonveg", allergens: [] });
    const d = pick("Bengaluru", (x) => x.allergens.includes("dairy"))!;
    await add(deps(), u, d.id);
    await updateProfile(depsFor(db), u.id, { allergens: ["dairy"] });
    const fresh = (await db.select().from(users).where(eq(users.id, u.id)))[0];
    await rejects(previewOrder(deps(), fresh), "ALLERGEN_CONFLICT");
    const cartWarn = await viewCart(deps(), fresh);
    expect(cartWarn.items[0].safe_for_you).toBe(false);
    expect(cartWarn.warnings.join(" ")).toMatch(/no longer suitable/);
  });

  it("empty cart cannot be previewed; a stated limit sticks and flags over-budget [GRD-05]", async () => {
    const u = await newUser({ diet: "nonveg", budget: 100000 });
    await rejects(previewOrder(deps(), u), "CART_EMPTY");
    const d = pick("Bengaluru", (x) => x.price > 120)!;
    await add(deps(), u, d.id);
    const p = await previewOrder(deps(), u, { maxTotal: 100 });
    expect(p.over_budget).toBe(true);
    expect(p.budget_limit).toBe(100);
    expect((await db.select().from(carts).where(eq(carts.userId, u.id)))[0].maxTotal).toBe(100);
  });

  it("order lifecycle follows the clock and cancel obeys the rules [CAT-05, CAT-06, ORD-04, ORD-05]", async () => {
    reset();
    const u = await newUser({ diet: "nonveg" });
    const d = pick("Bengaluru", () => true)!;
    await add(deps(), u, d.id);
    const p = await previewOrder(deps(), u);
    const o = await placeOrder(deps(), u, { confirmationId: p.confirmation_id });

    clock = { t: new Date(T0.getTime() + 25_000) };
    expect((await trackOrder(deps(), u, o.order_id)).status).toBe("ACCEPTED");
    clock = { t: new Date(T0.getTime() + 45_000) };
    expect((await trackOrder(deps(), u, o.order_id)).status).toBe("PREPARING");
    const e = await rejects(cancelOrder(deps(), u, o.order_id), "CANCEL_NOT_ALLOWED");
    expect(e.details?.status).toBe("PREPARING");
    clock = { t: new Date(T0.getTime() + 60 * 60 * 1000) };
    const done = await trackOrder(deps(), u, o.order_id);
    expect(done.status).toBe("DELIVERED");
    expect(done.eta_remaining_minutes).toBe(0);
    expect(done.timeline.map((t) => t.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
  });

  it("an early cancel works, is idempotent, and sticks [CAT-06]", async () => {
    reset();
    const u = await newUser({ diet: "nonveg" });
    await add(deps(), u, pick("Bengaluru", () => true)!.id);
    const o = await placeOrder(deps(), u, { confirmationId: (await previewOrder(deps(), u)).confirmation_id });
    clock = { t: new Date(T0.getTime() + 5_000) };
    expect((await cancelOrder(deps(), u, o.order_id)).status).toBe("CANCELLED");
    expect((await cancelOrder(deps(), u, o.order_id)).status).toBe("CANCELLED");
    clock = { t: new Date(T0.getTime() + 3_600_000) };
    expect((await trackOrder(deps(), u, o.order_id)).status).toBe("CANCELLED");
  });

  it("users cannot see or touch each other's orders, and bad ids are just 'not found' [AUTH-04]", async () => {
    reset();
    const a = await newUser({ diet: "nonveg" });
    const b = await newUser({ diet: "nonveg" });
    await add(deps(), a, pick("Bengaluru", () => true)!.id);
    const o = await placeOrder(deps(), a, { confirmationId: (await previewOrder(deps(), a)).confirmation_id });
    await rejects(trackOrder(deps(), b, o.order_id), "NOT_FOUND");
    await rejects(cancelOrder(deps(), b, o.order_id), "NOT_FOUND");
    await rejects(trackOrder(deps(), a, "not-a-uuid"), "NOT_FOUND");
    await rejects(trackOrder(deps(), a, "00000000-0000-4000-8000-000000000000"), "NOT_FOUND");
    expect((await viewCart(deps(), b)).items).toEqual([]);
    expect((await listOrders(deps(), b)).length).toBe(0);
  });

  it("only unused confirmations are cleaned up when a new preview is made", async () => {
    reset();
    const u = await newUser({ diet: "nonveg" });
    await add(deps(), u, pick("Bengaluru", () => true)!.id);
    const p1 = await previewOrder(deps(), u);
    await placeOrder(deps(), u, { confirmationId: p1.confirmation_id });
    await add(deps(), u, pick("Bengaluru", () => true)!.id);
    await previewOrder(deps(), u);
    const rows = await db.select().from(orderConfirmations).where(eq(orderConfirmations.userId, u.id));
    expect(rows.length).toBe(2); // the used one is kept as history, only the newest unused one exists
    expect(rows.filter((r) => r.usedAt === null).length).toBe(1);
  });
});
