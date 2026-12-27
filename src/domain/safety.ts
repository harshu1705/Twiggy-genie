// src/domain/safety.ts
// evaluateDish() is the single question every entry point asks:
// "is this dish safe for this person right now?" It lists EVERY reason it is not.

import { type Allergen, normalizeAllergens } from "./allergens";
import { type Diet, type VegType, isDietAllowed } from "./diet";

export interface DishFacts {
  id: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: readonly string[];
}

export interface SafetyProfile {
  diet: Diet;
  allergens: readonly string[];
}

export type SafetyReason =
  | { kind: "DIET"; diet: Diet }
  | { kind: "ALLERGEN"; allergen: string }
  | { kind: "NAME_TAG_MISMATCH"; detail: string };

export interface SafetyResult {
  safe: boolean;
  reasons: SafetyReason[];
}

// Defence in depth (GRD-09): if the dish NAME says one thing and its TAGS say
// another, trust the cautious reading. Only matters for users the word affects.
const ALLERGEN_NAME_HINTS: ReadonlyArray<readonly [RegExp, Allergen]> = [
  [/\b(peanuts?|groundnuts?)\b/i, "peanut"],
  [/\b(cashews?|almonds?|walnuts?|pistachios?|hazelnuts?)\b/i, "tree_nut"],
  [/\b(prawns?|shrimps?|crabs?|lobsters?)\b/i, "shellfish"],
  [/\b(paneer|cheese|butter|ghee|cream|curd|yogh?urt|raita|milk)\b/i, "dairy"],
  [/\beggs?\b/i, "egg"], // \b keeps "eggplant" out
  [/\b(soy|soya|tofu)\b/i, "soy"],
];
const NONVEG_NAME_HINT =
  /\b(chicken|mutton|lamb|fish|prawns?|shrimps?|crabs?|lobsters?|beef|pork|keema|squid)\b/i;
const EGG_NAME_HINT = /\beggs?\b/i;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function nameMentions(name: string, word: string): boolean {
  return new RegExp(`\\b${escapeRegExp(word)}s?\\b`, "i").test(name);
}

export function evaluateDish(
  profile: SafetyProfile,
  sessionExclusions: readonly string[],
  dish: DishFacts,
): SafetyResult {
  const reasons: SafetyReason[] = [];

  if (!isDietAllowed(profile.diet, dish)) {
    reasons.push({ kind: "DIET", diet: profile.diet });
  }

  const avoid = normalizeAllergens([...profile.allergens, ...sessionExclusions]);
  const dishAllergens = new Set<Allergen>(normalizeAllergens(dish.allergens).known);

  for (const a of avoid.known) {
    if (dishAllergens.has(a)) reasons.push({ kind: "ALLERGEN", allergen: a });
  }
  // Allergens outside our vocabulary (e.g. "fish"): all we can do is match the name.
  for (const word of avoid.unknown) {
    if (nameMentions(dish.name, word)) reasons.push({ kind: "ALLERGEN", allergen: word });
  }

  for (const [pattern, allergen] of ALLERGEN_NAME_HINTS) {
    if (avoid.known.includes(allergen) && !dishAllergens.has(allergen) && pattern.test(dish.name)) {
      reasons.push({
        kind: "NAME_TAG_MISMATCH",
        detail: `name suggests ${allergen} but the dish is not tagged ${allergen}`,
      });
    }
  }

  if (profile.diet !== "nonveg" && dish.vegType !== "nonveg" && NONVEG_NAME_HINT.test(dish.name)) {
    reasons.push({
      kind: "NAME_TAG_MISMATCH",
      detail: "name suggests a non-vegetarian ingredient but the dish is tagged vegetarian",
    });
  }
  if (
    (profile.diet === "veg" || profile.diet === "jain") &&
    dish.vegType === "veg" &&
    EGG_NAME_HINT.test(dish.name)
  ) {
    reasons.push({
      kind: "NAME_TAG_MISMATCH",
      detail: "name suggests egg but the dish is tagged vegetarian",
    });
  }

  return { safe: reasons.length === 0, reasons };
}
