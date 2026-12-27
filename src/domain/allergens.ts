// src/domain/allergens.ts
// Turns whatever a user or model says ("Peanuts", "tree nuts", "milk") into the
// dataset's exact 7-word vocabulary. Unknown words are KEPT, never dropped:
// silently ignoring an allergen is the worst possible failure.

export const ALLERGENS = [
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish",
] as const;
export type Allergen = (typeof ALLERGENS)[number];

// A Map (not a plain object) so words like "constructor" can never hit Object.prototype.
const SYNONYMS = new Map<string, readonly Allergen[]>([
  ["dairy", ["dairy"]],
  ["milk", ["dairy"]],
  ["lactose", ["dairy"]],
  ["gluten", ["gluten"]],
  ["wheat", ["gluten"]],
  ["soy", ["soy"]],
  ["soya", ["soy"]],
  ["peanut", ["peanut"]],
  ["groundnut", ["peanut"]],
  ["tree_nut", ["tree_nut"]],
  ["treenut", ["tree_nut"]],
  ["almond", ["tree_nut"]],
  ["cashew", ["tree_nut"]],
  ["walnut", ["tree_nut"]],
  ["pistachio", ["tree_nut"]],
  ["hazelnut", ["tree_nut"]],
  // "nuts" is ambiguous, so we are conservative and avoid both kinds.
  ["nut", ["peanut", "tree_nut"]],
  ["egg", ["egg"]],
  ["shellfish", ["shellfish"]],
  ["seafood", ["shellfish"]],
  ["prawn", ["shellfish"]],
  ["shrimp", ["shellfish"]],
  ["crab", ["shellfish"]],
  ["lobster", ["shellfish"]],
]);

function toKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function lookup(key: string): readonly Allergen[] | undefined {
  const direct = SYNONYMS.get(key);
  if (direct) return direct;
  return key.endsWith("s") ? SYNONYMS.get(key.slice(0, -1)) : undefined;
}

export interface NormalizedAllergens {
  known: Allergen[]; // in vocabulary order, deduplicated
  unknown: string[]; // original spelling, deduplicated case-insensitively
}

export function normalizeAllergens(input: readonly string[]): NormalizedAllergens {
  const found = new Set<Allergen>();
  const unknown: string[] = [];
  const seenUnknown = new Set<string>();

  for (const raw of input) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const hit = lookup(toKey(trimmed));
    if (hit) {
      for (const a of hit) found.add(a);
    } else {
      const lower = trimmed.toLowerCase();
      if (!seenUnknown.has(lower)) {
        seenUnknown.add(lower);
        unknown.push(trimmed);
      }
    }
  }
  return { known: ALLERGENS.filter((a) => found.has(a)), unknown };
}
