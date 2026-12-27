import { describe, it, expect } from "vitest";
import { evaluateDish, type DishFacts } from "../../src/domain/safety";

const dish = (o: Partial<DishFacts> = {}): DishFacts => ({
  id: "D1",
  name: "Paneer Tikka",
  vegType: "veg",
  jainFriendly: false,
  allergens: ["dairy"],
  ...o,
});
const kinds = (r: ReturnType<typeof evaluateDish>) => r.reasons.map((x) => x.kind);

describe("evaluateDish [GRD-02, GRD-03, GRD-04, GRD-09]", () => {
  it("is safe when nothing conflicts", () => {
    const r = evaluateDish({ diet: "veg", allergens: [] }, [], dish());
    expect(r.safe).toBe(true);
    expect(r.reasons).toEqual([]);
  });

  it("blocks a profile allergen", () => {
    const r = evaluateDish({ diet: "veg", allergens: ["dairy"] }, [], dish());
    expect(r.safe).toBe(false);
    expect(r.reasons).toEqual([{ kind: "ALLERGEN", allergen: "dairy" }]);
  });

  it("adds conversation-scoped exclusions to the profile", () => {
    const r = evaluateDish({ diet: "nonveg", allergens: [] }, ["peanuts"], dish({ allergens: ["peanut"] }));
    expect(r.safe).toBe(false);
  });

  it("understands synonyms (milk vs dairy tag)", () => {
    expect(evaluateDish({ diet: "veg", allergens: ["milk"] }, [], dish()).safe).toBe(false);
  });

  it("'nuts' blocks both peanut and tree_nut dishes", () => {
    const p = { diet: "nonveg", allergens: ["nuts"] } as const;
    expect(evaluateDish(p, [], dish({ allergens: ["peanut"] })).safe).toBe(false);
    expect(evaluateDish(p, [], dish({ allergens: ["tree_nut"] })).safe).toBe(false);
    expect(evaluateDish(p, [], dish({ allergens: ["soy"] })).safe).toBe(true);
  });

  it("reports EVERY reason, diet first", () => {
    const r = evaluateDish(
      { diet: "veg", allergens: ["dairy"] },
      [],
      dish({ name: "Butter Chicken", vegType: "nonveg", allergens: ["dairy"] }),
    );
    expect(kinds(r)).toEqual(["DIET", "ALLERGEN"]);
  });

  it("matches unknown allergens against the dish name", () => {
    const p = { diet: "nonveg", allergens: ["fish"] } as const;
    const fish = evaluateDish(p, [], dish({ name: "Fish Curry", vegType: "nonveg", allergens: [] }));
    expect(fish.safe).toBe(false);
    expect(fish.reasons).toEqual([{ kind: "ALLERGEN", allergen: "fish" }]);
    expect(evaluateDish(p, [], dish({ allergens: [] })).safe).toBe(true);
  });

  it("flags a name/tag mismatch for an allergen the user avoids", () => {
    const d = dish({ name: "Prawn Masala", vegType: "nonveg", allergens: [] });
    expect(kinds(evaluateDish({ diet: "nonveg", allergens: ["shellfish"] }, [], d))).toEqual(["NAME_TAG_MISMATCH"]);
    // ...but does not punish users it doesn't affect
    expect(evaluateDish({ diet: "nonveg", allergens: [] }, [], d).safe).toBe(true);
  });

  it("flags a non-veg name tagged vegetarian for veg diets only", () => {
    const d = dish({ name: "Chicken Biryani", vegType: "veg", allergens: [] });
    expect(kinds(evaluateDish({ diet: "veg", allergens: [] }, [], d))).toEqual(["NAME_TAG_MISMATCH"]);
    expect(kinds(evaluateDish({ diet: "jain", allergens: [] }, [], d))).toContain("NAME_TAG_MISMATCH");
    expect(evaluateDish({ diet: "nonveg", allergens: [] }, [], d).safe).toBe(true);
  });

  it("flags an egg name tagged veg for veg/jain but not eggetarian", () => {
    const d = dish({ name: "Egg Curry", vegType: "veg", allergens: [] });
    expect(evaluateDish({ diet: "veg", allergens: [] }, [], d).safe).toBe(false);
    expect(evaluateDish({ diet: "jain", allergens: [] }, [], d).safe).toBe(false);
    expect(evaluateDish({ diet: "eggetarian", allergens: [] }, [], d).safe).toBe(true);
  });

  it("does not false-flag eggplant or chickpea", () => {
    const eggplant = dish({ name: "Eggplant Bharta", allergens: [] });
    expect(evaluateDish({ diet: "veg", allergens: ["egg"] }, [], eggplant).safe).toBe(true);
    const chickpea = dish({ name: "Chickpea Curry", allergens: [] });
    expect(evaluateDish({ diet: "veg", allergens: [] }, [], chickpea).safe).toBe(true);
  });
});
