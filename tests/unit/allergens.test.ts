import { describe, it, expect } from "vitest";
import { ALLERGENS, normalizeAllergens } from "../../src/domain/allergens";

describe("normalizeAllergens [GRD-01]", () => {
  it("exposes exactly the dataset vocabulary", () => {
    expect([...ALLERGENS]).toEqual(["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"]);
  });

  it("passes canonical names through", () => {
    expect(normalizeAllergens(["dairy", "gluten"]).known).toEqual(["dairy", "gluten"]);
  });

  it("tolerates case, spaces, hyphens and plurals", () => {
    const r = normalizeAllergens(["Peanuts", " EGGS ", "Tree Nuts", "tree-nut"]);
    expect(r.known).toEqual(["peanut", "tree_nut", "egg"]);
    expect(r.unknown).toEqual([]);
  });

  it("maps synonyms", () => {
    expect(normalizeAllergens(["milk"]).known).toEqual(["dairy"]);
    expect(normalizeAllergens(["lactose"]).known).toEqual(["dairy"]);
    expect(normalizeAllergens(["wheat"]).known).toEqual(["gluten"]);
    expect(normalizeAllergens(["soya"]).known).toEqual(["soy"]);
    expect(normalizeAllergens(["seafood"]).known).toEqual(["shellfish"]);
    expect(normalizeAllergens(["prawns"]).known).toEqual(["shellfish"]);
    expect(normalizeAllergens(["groundnut"]).known).toEqual(["peanut"]);
    expect(normalizeAllergens(["cashews"]).known).toEqual(["tree_nut"]);
  });

  it("treats the ambiguous word 'nuts' conservatively (peanut AND tree_nut)", () => {
    expect(normalizeAllergens(["nuts"]).known).toEqual(["peanut", "tree_nut"]);
  });

  it("keeps unknown allergens instead of dropping them", () => {
    const r = normalizeAllergens(["fish", "  Sesame ", "FISH"]);
    expect(r.known).toEqual([]);
    expect(r.unknown).toEqual(["fish", "Sesame"]);
  });

  it("ignores empty strings and handles empty input", () => {
    expect(normalizeAllergens(["", "   "])).toEqual({ known: [], unknown: [] });
    expect(normalizeAllergens([])).toEqual({ known: [], unknown: [] });
  });

  it("deduplicates", () => {
    expect(normalizeAllergens(["egg", "Eggs", "EGG"]).known).toEqual(["egg"]);
  });

  it("is not fooled by object-prototype words", () => {
    expect(normalizeAllergens(["constructor", "__proto__", "toString"]).unknown).toEqual([
      "constructor",
      "__proto__",
      "toString",
    ]);
  });
});
