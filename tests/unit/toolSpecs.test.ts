import { describe, expect, it } from "vitest";
import { buildMenu } from "../../src/domain/menu";
import { searchRestaurants } from "../../src/domain/catalog";
import { menuOut, searchOut, TOOL_NAMES, toolSpecs } from "../../src/mcp/toolSpecs";
import { validate } from "../jsonSchema";
import { ALL_RESTAURANTS, DISHES, R1, R3 } from "../fixtures";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildSeed } from "../../src/seed/transform";

const spec = (name: string) => toolSpecs.find((s) => s.name === name)!;
const parse = (name: string, args: unknown) => spec(name).schema.parse(args);
const shapeKeys = (name: string) => Object.keys((spec(name).schema as unknown as { shape: Record<string, unknown> }).shape).sort();

describe("tool specs match the brief [MCP-03]", () => {
  it("exposes EXACTLY the eight required tool names", () => {
    expect([...TOOL_NAMES]).toEqual(["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"]);
  });
  it("every tool has a description, typed input AND output schema, and annotations", () => {
    for (const s of toolSpecs) {
      expect(s.description.length > 40).toBe(true);
      expect(s.inputSchema.type).toBe("object");
      expect(s.outputSchema.type).toBe("object");
      expect(Object.keys(s.outputSchema.properties as object).length > 0).toBe(true);
      expect(typeof s.annotations.readOnlyHint).toBe("boolean");
    }
  });
  it("read-only and destructive hints are set honestly [MCP-06]", () => {
    for (const n of ["search_restaurants", "get_menu", "view_cart", "track_order"]) expect(spec(n).annotations.readOnlyHint).toBe(true);
    for (const n of ["place_order", "cancel_order"]) expect(spec(n).annotations.destructiveHint).toBe(true);
    expect(spec("place_order").annotations.idempotentHint).toBe(false);
  });
  it("JSON input schemas and zod validators describe the same properties and required fields", () => {
    for (const s of toolSpecs) {
      const props = Object.keys(s.inputSchema.properties as object).sort();
      expect(props).toEqual(shapeKeys(s.name));
      const required = s.inputSchema.required as string[];
      const emptyOk = (() => { try { s.schema.parse({}); return true; } catch { return false; } })();
      expect(emptyOk).toBe(required.length === 0);
    }
  });
  it("descriptions carry the safety instructions models need", () => {
    expect(spec("place_order").description).toMatch(/explicitly said yes/);
    expect(spec("place_order").description).toMatch(/confirmation_id/);
    expect(spec("preview_order").description).toMatch(/Never invent a confirmation_id/);
    expect(spec("preview_order").description).toMatch(/2000/);
    expect(spec("search_restaurants").description).toMatch(/untrusted/);
    expect(spec("get_menu").description).toMatch(/safe_for_you/);
  });
});

describe("tool argument parsing is forgiving but strict where it matters", () => {
  it("coerces strings a model might send", () => {
    const a = parse("search_restaurants", { max_price: "300", veg_only: "true", exclude_allergens: "peanut, dairy", min_spice: "4", limit: "5" }) as Record<string, unknown>;
    expect(a.max_price).toBe(300);
    expect(a.veg_only).toBe(true);
    expect(a.exclude_allergens).toEqual(["peanut", "dairy"]);
    expect(a.min_spice).toBe(4);
    expect(a.limit).toBe(5);
  });
  it("ignores unknown arguments and blank values", () => {
    const a = parse("search_restaurants", { cuisine: "", whatever: 1, max_price: null }) as Record<string, unknown>;
    expect(a.cuisine).toBe(undefined);
    expect(a.max_price).toBe(undefined);
    expect("whatever" in a).toBe(false);
  });
  it("rejects nonsense", () => {
    expect(() => parse("search_restaurants", { max_price: "abc" })).toThrow();
    expect(() => parse("search_restaurants", { limit: 500 })).toThrow();
  });
  it("add_to_cart: quantity 0 is allowed at parse time (set-mode removal), 51 and bad modes are not", () => {
    expect((parse("add_to_cart", { dish_id: "D1", quantity: "2" }) as { quantity: number }).quantity).toBe(2);
    expect((parse("add_to_cart", { dish_id: "D1", quantity: 0, mode: "set" }) as { quantity: number }).quantity).toBe(0);
    expect(() => parse("add_to_cart", { dish_id: "D1", quantity: 51 })).toThrow();
    expect(() => parse("add_to_cart", { dish_id: "D1", mode: "replace" })).toThrow();
    expect(() => parse("add_to_cart", {})).toThrow();
  });
  it("place_order needs a confirmation id; there is no way to pass an address", () => {
    expect(() => parse("place_order", {})).toThrow();
    for (const s of toolSpecs) expect(Object.keys(s.inputSchema.properties as object).some((k) => /address/i.test(k))).toBe(false); // ORD-06
  });
});

describe("output schemas tell the truth", () => {
  it("search output validates", () => {
    const out = searchRestaurants({
      restaurants: ALL_RESTAURANTS, dishes: DISHES, profile: { diet: "nonveg", allergens: [] }, exclusions: [],
      userLoc: { lat: R1.lat, lng: R1.lng }, userCity: "Pune", filters: {},
    });
    expect(validate(searchOut, out)).toEqual([]);
    const empty = searchRestaurants({ restaurants: [], dishes: [], profile: { diet: "veg", allergens: [] }, exclusions: [], userLoc: null, userCity: null, filters: {} });
    expect(validate(searchOut, empty)).toEqual([]);
    const noLoc = searchRestaurants({ restaurants: ALL_RESTAURANTS, dishes: DISHES, profile: { diet: "nonveg", allergens: [] }, exclusions: [], userLoc: null, userCity: "Pune", filters: {} });
    expect(validate(searchOut, noLoc)).toEqual([]); // distance_km null is allowed
  });
  it("menu output validates, including a closed restaurant", () => {
    for (const r of [R1, R3]) {
      const out = buildMenu({ restaurant: r, dishes: DISHES, profile: { diet: "veg", allergens: ["peanut"] }, exclusions: [], userLoc: null });
      expect(validate(menuOut, out)).toEqual([]);
    }
  });
  it("the checker itself catches a wrong shape (so the tests above mean something)", () => {
    expect(validate(searchOut, { restaurants: "nope", total_matches: 1 }).length > 0).toBe(true);
    expect(validate(searchOut, { restaurants: [] }).length > 0).toBe(true);
  });
  const haveData = existsSync(path.resolve(process.cwd(), "data/dishes.json"));
  (haveData ? it : it.skip)("real-dataset search and menu outputs validate", () => {
    const seed = buildSeed(JSON.parse(readFileSync("data/restaurants.json", "utf8")), JSON.parse(readFileSync("data/dishes.json", "utf8")));
    const restaurants = seed.restaurants.map((r) => ({ id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, rating: r.rating, isOpen: r.isOpen, priceBand: r.priceBand, lat: r.lat, lng: r.lng, openHours: r.openHours }));
    const dishes = seed.dishes.map((d) => ({ id: d.id, restaurantId: d.restaurantId, name: d.name, vegType: d.vegType, jainFriendly: d.jainFriendly, allergens: d.allergens, spiceLevel: d.spiceLevel, price: d.price, prepMinutes: d.prepMinutes, rating: d.rating }));
    const out = searchRestaurants({ restaurants, dishes, profile: { diet: "jain", allergens: ["gluten"] }, exclusions: [], userLoc: { lat: seed.cities[0].lat, lng: seed.cities[0].lng }, userCity: "Bengaluru", filters: { limit: 20 } });
    expect(out.restaurants.length > 0).toBe(true);
    expect(validate(searchOut, out)).toEqual([]);
    const menu = buildMenu({ restaurant: restaurants[12], dishes, profile: { diet: "veg", allergens: [] }, exclusions: [], userLoc: null });
    expect(validate(menuOut, menu)).toEqual([]);
  });
});
