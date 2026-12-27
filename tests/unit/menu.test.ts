import { describe, expect, it } from "vitest";
import { buildMenu, describeReason } from "../../src/domain/menu";
import { DISHES, R1, R3 } from "../fixtures";

describe("buildMenu [CAT-02]", () => {
  const m = (profile: { diet: "veg" | "jain" | "eggetarian" | "nonveg"; allergens: string[] }, exclusions: string[] = []) =>
    buildMenu({ restaurant: R1, dishes: DISHES, profile, exclusions, userLoc: { lat: R1.lat, lng: R1.lng } });

  it("lists only that restaurant's dishes, sorted by id", () => {
    expect(m({ diet: "nonveg", allergens: [] }).dishes.map((d) => d.id)).toEqual(["D1", "D2", "D3", "D4"]);
  });
  it("marks each dish safe or unsafe with plain reasons", () => {
    const menu = m({ diet: "veg", allergens: ["peanut"] });
    const byId = Object.fromEntries(menu.dishes.map((d) => [d.id, d]));
    expect(byId.D1.safe_for_you).toBe(true);
    expect(byId.D2.unsafe_reasons).toEqual(["not suitable for a veg diet"]);
    expect(byId.D3.unsafe_reasons).toEqual(["contains peanut"]);
    expect(byId.D4.safe_for_you).toBe(false);
    expect(menu.safe_dish_count).toBe(1);
  });
  it("applies conversation-scoped exclusions (\"no peanuts\" said in chat) [GRD-04]", () => {
    const menu = m({ diet: "nonveg", allergens: [] }, ["peanuts"]);
    const d3 = menu.dishes.find((d) => d.id === "D3")!;
    expect(d3.safe_for_you).toBe(false);
    expect(d3.unsafe_reasons).toEqual(["contains peanut"]);
    expect(menu.dishes.find((d) => d.id === "D1")!.safe_for_you).toBe(true);
  });
  it("says 'not Jain-friendly' for jain users", () => {
    expect(m({ diet: "jain", allergens: [] }).dishes[0].unsafe_reasons).toEqual(["not Jain-friendly"]);
  });
  it("includes per-dish ETA and distance", () => {
    const menu = m({ diet: "nonveg", allergens: [] });
    expect(menu.dishes[0].eta_minutes).toBe(23);
    expect(menu.restaurant.distance_km).toBe(0);
  });
  it("still shows a closed restaurant's menu, flagged closed", () => {
    const menu = buildMenu({ restaurant: R3, dishes: DISHES, profile: { diet: "nonveg", allergens: [] }, exclusions: [], userLoc: null });
    expect(menu.restaurant.is_open).toBe(false);
    expect(menu.dishes.length).toBe(1);
    expect(menu.restaurant.distance_km).toBe(null);
  });
  it("describeReason covers every reason kind", () => {
    expect(describeReason({ kind: "ALLERGEN", allergen: "soy" })).toBe("contains soy");
    expect(describeReason({ kind: "NAME_TAG_MISMATCH", detail: "x" })).toBe("x");
  });
});
