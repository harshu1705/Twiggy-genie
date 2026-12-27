import { describe, expect, it } from "vitest";
import { searchRestaurants, type SearchFilters, type SearchInput } from "../../src/domain/catalog";
import { haversineKm, travelMinutes } from "../../src/domain/eta";
import { ALL_RESTAURANTS, DISHES, R1, R2, dish, rest } from "../fixtures";

const at = { lat: R1.lat, lng: R1.lng }; // user standing at R1
const base = (filters: SearchFilters = {}, o: Partial<SearchInput> = {}): SearchInput => ({
  restaurants: ALL_RESTAURANTS, dishes: DISHES, profile: { diet: "nonveg", allergens: [] },
  exclusions: [], userLoc: at, userCity: "Pune", filters, ...o,
});
const ids = (i: SearchInput) => searchRestaurants(i).restaurants.map((r) => r.id);
const tops = (i: SearchInput, rid: string) =>
  searchRestaurants(i).restaurants.find((r) => r.id === rid)?.top_matches.map((m) => m.dish_id).sort() ?? [];

describe("searchRestaurants filters [CAT-01]", () => {
  it("defaults to the user's city, hides closed restaurants, sorts by rating", () => {
    expect(ids(base())).toEqual(["R1", "R2"]);
  });
  it("openOnly=false includes closed restaurants, flagged is_open=false", () => {
    const r = searchRestaurants(base({ openOnly: false })).restaurants;
    expect(r.map((x) => x.id)).toEqual(["R3", "R1", "R2"]);
    expect(r[0].is_open).toBe(false);
  });
  it("explicit city with an alias", () => {
    expect(ids(base({ city: "Bombay" }))).toEqual(["R4"]);
  });
  it("cuisine matches partially and case-insensitively", () => {
    expect(ids(base({ cuisine: "INDIAN" }))).toEqual(["R2"]);
  });
  it("minRating", () => {
    expect(ids(base({ minRating: 4 }))).toEqual(["R1"]);
  });
  it("vegOnly keeps only plain-veg dishes (not egg, not nonveg)", () => {
    const i = base({ vegOnly: true });
    expect(tops(i, "R1")).toEqual(["D1", "D3"]);
  });
  it("maxPrice applies per dish and drops restaurants with nothing cheap enough", () => {
    expect(ids(base({ maxPrice: 100 }))).toEqual(["R1"]);
    expect(tops(base({ maxPrice: 100 }), "R1")).toEqual(["D3"]);
  });
  it("maxEtaMinutes uses dish prep + travel from the user's location", () => {
    // standing at R1: travel = 3 min. Dish ETAs: D1 23, D2 28, D3 13, D4 18.
    const r = searchRestaurants(base({ maxEtaMinutes: 20 })).restaurants;
    expect(r.map((x) => x.id)).toEqual(["R1"]);
    expect(r[0].matching_dish_count).toBe(2);
    expect(r[0].fastest_eta_minutes).toBe(13);
    expect(searchRestaurants(base({ maxEtaMinutes: 23 })).restaurants[0].matching_dish_count).toBe(3);
  });
  it("travel time grows with distance (R2 is far)", () => {
    const farTravel = travelMinutes(haversineKm(at, R2));
    const r2 = searchRestaurants(base()).restaurants.find((x) => x.id === "R2")!;
    expect(r2.fastest_eta_minutes).toBe(12 + farTravel);
    expect(farTravel > 20).toBe(true);
  });
  it("spice range [CAT-08]", () => {
    expect(tops(base({ minSpice: 4 }), "R1")).toEqual(["D2"]);
    expect(tops(base({ maxSpice: 1 }), "R1")).toEqual(["D3"]);
  });
});

describe("searchRestaurants safety [GRD-02, GRD-03]", () => {
  it("never surfaces a dish the user can't eat, and counts what it hid", () => {
    const i = base({}, { profile: { diet: "veg", allergens: ["peanut"] } });
    const r1 = searchRestaurants(i).restaurants.find((x) => x.id === "R1")!;
    expect(r1.top_matches.map((m) => m.dish_id)).toEqual(["D1"]);
    expect(r1.hidden_unsafe_dish_count).toBe(3); // chicken, peanut chaat, egg curry
  });
  it("drops a restaurant when every dish is unsafe", () => {
    // veg + dairy allergy: R1 keeps the (veg, dairy-free) Peanut Chaat, R2 is all dairy
    expect(ids(base({}, { profile: { diet: "veg", allergens: ["dairy"] } }))).toEqual(["R1"]);
    // veg + dairy + peanut: nothing left anywhere
    expect(ids(base({}, { profile: { diet: "veg", allergens: ["dairy", "peanut"] } }))).toEqual([]);
  });
  it("jain users only see jain-friendly dishes", () => {
    const i = base({}, { profile: { diet: "jain", allergens: [] } });
    expect(ids(i)).toEqual(["R2"]);
    expect(tops(i, "R2")).toEqual(["D5"]);
  });
  it("conversation-scoped exclusions are honoured", () => {
    const i = base({}, { exclusions: ["peanuts"] });
    expect(tops(i, "R1")).not.toContain("D3");
  });
});

describe("searchRestaurants text query", () => {
  it("matches restaurant name, cuisine and dish names", () => {
    expect(ids(base({ query: "biryani" }))).toEqual(["R1"]);
    expect(ids(base({ query: "paneer" }))).toEqual(["R2"]);
    expect(ids(base({ query: "tandoor nights" }))).toEqual(["R2"]);
  });
  it("ranks dishes that share the requested cuisine ahead of unrelated dishes", () => {
    const dishes = [...DISHES, dish({ id: "D9", restaurantId: "R1", name: "Chocolate Cake", rating: 5 })];
    const out = searchRestaurants(base({ cuisine: "Biryani" }, { dishes }));
    expect(out.restaurants[0].top_matches[0].name).toBe("Chicken Biryani");
  });
  it("falls back to closest matches with a note when nothing matches exactly", () => {
    const out = searchRestaurants(base({ query: "Spice House 7" }));
    expect(out.restaurants.map((r) => r.id)).toEqual(["R1"]);
    expect(out.note).toMatch(/closest matches/);
    expect(out.note).toMatch(/No dish names match/);
  });
  it("ranks better text matches first, before rating", () => {
    const out = searchRestaurants(base({ query: "paneer tikka" }));
    expect(out.restaurants[0].id).toBe("R2");
    expect(out.restaurants[0].top_matches[0].dish_id).toBe("D5");
  });
});

describe("searchRestaurants ordering, paging and explanations", () => {
  it("is deterministic and breaks ties by id", () => {
    const twinA = rest({ id: "RA", rating: 4.5 });
    const twinB = rest({ id: "RB", rating: 4.5 });
    const dishes = [dish({ id: "DA", restaurantId: "RA" }), dish({ id: "DB", restaurantId: "RB" })];
    const i = base({}, { restaurants: [twinB, twinA], dishes });
    expect(ids(i)).toEqual(["RA", "RB"]);
    expect(searchRestaurants(i)).toEqual(searchRestaurants(i));
  });
  it("pages results and clamps the limit", () => {
    const page = searchRestaurants(base({ limit: 1, offset: 1 }));
    expect(page.restaurants.map((r) => r.id)).toEqual(["R2"]);
    expect(page.total_matches).toBe(2);
    expect(searchRestaurants(base({ limit: 0 })).restaurants.length).toBe(1);
    expect(searchRestaurants(base({ limit: 999 })).restaurants.length).toBe(2);
  });
  it("explains which single filter blocks an impossible request [E5]", () => {
    const out = searchRestaurants(base({ maxEtaMinutes: 5, maxPrice: 300 }));
    expect(out.restaurants).toEqual([]);
    expect(out.note).toMatch(/max_eta_minutes/);
  });
  it("works without a known location, assuming 5 km", () => {
    const r = searchRestaurants(base({}, { userLoc: null })).restaurants.find((x) => x.id === "R1")!;
    expect(r.distance_km).toBe(null);
    expect(r.fastest_eta_minutes).toBe(10 + travelMinutes(5));
  });
  it("never returns restaurant descriptions (injection surface)", () => {
    const r = searchRestaurants(base()).restaurants[0] as unknown as Record<string, unknown>;
    expect("description" in r).toBe(false);
  });
});
