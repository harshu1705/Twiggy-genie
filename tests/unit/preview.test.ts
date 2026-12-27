import { describe, expect, it } from "vitest";
import { buildPreview, cartHashFor, type PreviewUser } from "../../src/domain/preview";
import { travelMinutes } from "../../src/domain/eta";
import { DISHES, R1, R3, dish } from "../fixtures";
import { expectDomainError } from "../helpers";

const dishMap = new Map(DISHES.map((d) => [d.id, d]));
const user: PreviewUser = { diet: "nonveg", allergens: [], defaultBudget: 500, city: "Pune", address: "12 FC Road, Pune" };
const loc = { lat: R1.lat, lng: R1.lng };
const cart = (lines: Array<[string, number]>, o: object = {}, prices: ReadonlyMap<string, { price: number }> = dishMap) => ({
  restaurantId: "R1", maxTotal: null as number | null, excludeAllergens: [] as string[],
  lines: lines.map(([dishId, quantity]) => ({ dishId, quantity, unitPrice: prices.get(dishId)!.price })), ...o,
});
const run = (c = cart([["D1", 2], ["D2", 1]]), o: Partial<Parameters<typeof buildPreview>[0]> = {}) =>
  buildPreview({ cart: c, dishes: dishMap, restaurant: R1, user, userLoc: loc, ...o });

describe("buildPreview [CART-05]", () => {
  it("totals, ETA (slowest item + travel) and a hash", () => {
    const p = run();
    expect(p.total).toBe(2 * 200 + 320);
    expect(p.lines.map((l) => l.line_total)).toEqual([400, 320]);
    expect(p.etaMinutes).toBe(25 + 3); // slowest prep (chicken biryani) + minimum travel
    expect(p.cartHash).toMatch(/^[0-9a-f]{64}$/);
    expect(p.address).toBe("12 FC Road, Pune");
    expect(p.overBudget).toBe(true); // 720 > 500
  });
  it("matches cartHashFor, so place_order can recompute it independently", () => {
    const p = run();
    expect(cartHashFor({ restaurantId: "R1", lines: cart([["D1", 2], ["D2", 1]]).lines, dishes: dishMap, address: p.address })).toBe(p.cartHash);
  });
  it("hash changes with quantity or address, not with line order", () => {
    const a = run().cartHash;
    expect(run(cart([["D1", 3], ["D2", 1]])).cartHash).not.toBe(a);
    expect(run(cart([["D2", 1], ["D1", 2]])).cartHash).toBe(a);
    expect(run(cart([["D1", 2], ["D2", 1]]), { user: { ...user, address: "221B Baker Street" } }).cartHash).not.toBe(a);
  });
  it("uses a default address when the profile has none", () => {
    expect(run(cart([["D1", 1]]), { user: { ...user, address: null } }).address).toBe("Twiggy delivery address, Pune");
  });
  it("warns and assumes 5 km when the location is unknown", () => {
    const p = run(cart([["D1", 1]]), { userLoc: null });
    expect(p.etaMinutes).toBe(20 + travelMinutes(5));
    expect(p.warnings.join(" ")).toMatch(/approximate/);
  });
});

describe("buildPreview refuses unsafe or invalid carts [CART-06, GRD-10]", () => {
  it("empty cart", () => {
    expectDomainError(() => run(cart([])), "CART_EMPTY");
    expectDomainError(() => run(cart([["D1", 1]], { restaurantId: null })), "CART_EMPTY");
  });
  it("closed restaurant, missing restaurant, missing dish", () => {
    expectDomainError(() => run(cart([["D1", 1]]), { restaurant: { ...R1, isOpen: false } }), "RESTAURANT_CLOSED");
    expectDomainError(() => run(cart([["D1", 1]]), { restaurant: null }), "NOT_FOUND");
    expectDomainError(() => run(cart([["D1", 1]]), { dishes: new Map() }), "DISH_NOT_FOUND");
    expect(R3.isOpen).toBe(false);
  });
  it("an allergen added to the profile AFTER the item went in blocks the preview", () => {
    expectDomainError(() => run(cart([["D3", 1]]), { user: { ...user, allergens: ["peanut"] } }), "ALLERGEN_CONFLICT");
  });
  it("a diet change blocks the preview", () => {
    expectDomainError(() => run(cart([["D2", 1]]), { user: { ...user, diet: "veg" } }), "DIET_CONFLICT");
  });
  it("conversation-scoped exclusions on the cart apply", () => {
    expectDomainError(() => run(cart([["D3", 1]], { excludeAllergens: ["peanuts"] })), "ALLERGEN_CONFLICT");
  });
  it("order value cap", () => {
    const big = new Map(dishMap).set("DX", dish({ id: "DX", restaurantId: "R1", price: 900 }));
    expectDomainError(() => run(cart([["DX", 23]], {}, big), { dishes: big }), "ORDER_LIMIT_EXCEEDED"); // 20700 > 20000
    expect(run(cart([["DX", 22]], {}, big), { dishes: big }).total).toBe(19800); // under the cap is fine
  });
});

describe("buildPreview budget and high-value rules [GRD-05, GRD-08, ORD-02]", () => {
  it("not over budget at exactly the limit, over by one rupee more", () => {
    const d = new Map(dishMap).set("DZ", dish({ id: "DZ", restaurantId: "R1", price: 250 })).set("DW", dish({ id: "DW", restaurantId: "R1", price: 251 }));
    const exact = run(cart([["DZ", 2]], {}, d), { dishes: d });
    expect(exact.total).toBe(500);
    expect(exact.overBudget).toBe(false);
    expect(exact.budgetLimit).toBe(500);
    expect(run(cart([["DZ", 1], ["DW", 1]], {}, d), { dishes: d }).overBudget).toBe(true); // 501
  });
  it("the strictest cap wins: profile, session maxTotal, or the tool argument", () => {
    expect(run(cart([["D1", 1]]), { maxTotalParam: 150 }).overBudget).toBe(true);
    expect(run(cart([["D1", 1]], { maxTotal: 180 })).budgetLimit).toBe(180);
    expect(run(cart([["D1", 1]]), { maxTotalParam: 150 }).warnings.join(" ")).toMatch(/budget limit of ₹150/);
  });
  it("needs the second confirmation strictly above ₹2000", () => {
    const d = new Map(dishMap).set("DY", dish({ id: "DY", restaurantId: "R1", price: 1000 }));
    const at2000 = run(cart([["DY", 2]], {}, d), { dishes: d });
    expect(at2000.total).toBe(2000);
    expect(at2000.requiresExtraConfirmation).toBe(false);
    const at2200 = run(cart([["DY", 2], ["D1", 1]], {}, d), { dishes: d });
    expect(at2200.requiresExtraConfirmation).toBe(true);
    expect(at2200.warnings.join(" ")).toMatch(/second time/);
  });
});
