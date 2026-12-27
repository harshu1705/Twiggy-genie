// src/domain/catalog.ts
// Restaurant search (CAT-01). Pure: callers hand in already-loaded rows.
// Filtering happens at DISH level (is there a dish that fits everything?) because that is
// what a user means by "something spicy under 300 that arrives in 30 minutes".

import { resolveCity } from "./cities";
import type { VegType } from "./diet";
import { haversineKm, median, travelMinutes, type LatLng } from "./eta";
import { evaluateDish, type DishFacts, type SafetyProfile } from "./safety";

export interface RestaurantFacts {
  id: string; name: string; city: string; cuisine: string;
  rating: number; isOpen: boolean; priceBand: number;
  lat: number; lng: number; openHours: string;
}
export interface DishRecord extends DishFacts {
  restaurantId: string; spiceLevel: number; price: number; prepMinutes: number; rating: number;
}

export interface SearchFilters {
  city?: string; cuisine?: string; vegOnly?: boolean; maxPrice?: number; minRating?: number;
  maxEtaMinutes?: number; minSpice?: number; maxSpice?: number; query?: string;
  openOnly?: boolean; limit?: number; offset?: number;
}

export interface SearchInput {
  restaurants: readonly RestaurantFacts[];
  dishes: readonly DishRecord[];
  profile: SafetyProfile;
  exclusions: readonly string[];
  userLoc: LatLng | null;
  userCity: string | null;
  filters: SearchFilters;
}

export interface TopMatch {
  dish_id: string; name: string; price: number; spice_level: number;
  veg_type: VegType; eta_minutes: number; rating: number;
}
export interface RestaurantResult {
  id: string; name: string; city: string; cuisine: string; rating: number;
  is_open: boolean; price_band: number; distance_km: number | null;
  eta_minutes: number; fastest_eta_minutes: number;
  matching_dish_count: number; hidden_unsafe_dish_count: number; top_matches: TopMatch[];
}
export interface SearchOutput {
  restaurants: RestaurantResult[]; total_matches: number; note?: string;
}

export const ASSUMED_KM_WITHOUT_LOCATION = 5;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 20;

const tokens = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

type Internal = { result: RestaurantResult; score: number; dishQueryMatches: number };

function runSearch(input: SearchInput, queryMode: "all" | "any"): Internal[] {
  const { filters, profile, exclusions } = input;
  const openOnly = filters.openOnly ?? true;
  const wantedCity = filters.city ? (resolveCity(filters.city) ?? filters.city.trim()) : input.userCity;
  const qTokens = filters.query ? tokens(filters.query) : [];
  const out: Internal[] = [];

  for (const r of input.restaurants) {
    if (wantedCity && r.city.toLowerCase() !== wantedCity.toLowerCase()) continue;
    if (filters.cuisine && !r.cuisine.toLowerCase().includes(filters.cuisine.trim().toLowerCase())) continue;
    if (filters.minRating !== undefined && r.rating < filters.minRating) continue;
    if (openOnly && !r.isOpen) continue;

    const km = input.userLoc ? haversineKm(input.userLoc, r) : null;
    const travel = travelMinutes(km ?? ASSUMED_KM_WITHOUT_LOCATION);

    let hiddenUnsafe = 0;
    const matching: DishRecord[] = [];
    for (const d of input.dishes) {
      if (d.restaurantId !== r.id) continue;
      if (!evaluateDish(profile, exclusions, d).safe) { hiddenUnsafe++; continue; }
      if (filters.vegOnly && d.vegType !== "veg") continue;
      if (filters.maxPrice !== undefined && d.price > filters.maxPrice) continue;
      if (filters.minSpice !== undefined && d.spiceLevel < filters.minSpice) continue;
      if (filters.maxSpice !== undefined && d.spiceLevel > filters.maxSpice) continue;
      if (filters.maxEtaMinutes !== undefined && d.prepMinutes + travel > filters.maxEtaMinutes) continue;
      matching.push(d);
    }
    if (matching.length === 0) continue;

    let score = 0;
    if (qTokens.length > 0) {
      const nameTokens = new Set(tokens(`${r.name} ${r.cuisine}`));
      const dishTokens = new Set(matching.flatMap((d) => tokens(d.name)));
      let hits = 0;
      for (const t of qTokens) {
        if (nameTokens.has(t)) { score += 2; hits++; }
        else if (dishTokens.has(t)) { score += 1; hits++; }
      }
      if (queryMode === "all" ? hits < qTokens.length : hits === 0) continue;
    }

    const dishTokens = qTokens.length > 0 ? qTokens : tokens(filters.cuisine ?? "");
    const dishScore = (d: DishRecord) => tokens(d.name).filter((t) => dishTokens.includes(t)).length;
    const dishQueryMatches = qTokens.length ? matching.filter((d) => dishScore(d) > 0).length : 0;
    const top = [...matching]
      .sort((a, b) => dishScore(b) - dishScore(a) || b.rating - a.rating || a.price - b.price || a.id.localeCompare(b.id))
      .slice(0, 3)
      .map<TopMatch>((d) => ({
        dish_id: d.id, name: d.name, price: d.price, spice_level: d.spiceLevel,
        veg_type: d.vegType, eta_minutes: d.prepMinutes + travel, rating: d.rating,
      }));

    const preps = matching.map((d) => d.prepMinutes);
    out.push({
      result: {
        id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, rating: r.rating,
        is_open: r.isOpen, price_band: r.priceBand,
        distance_km: km === null ? null : Math.round(km * 10) / 10,
        eta_minutes: median(preps) + travel, fastest_eta_minutes: Math.min(...preps) + travel,
        matching_dish_count: matching.length, hidden_unsafe_dish_count: hiddenUnsafe,
        top_matches: top,
      },
      score,
      dishQueryMatches,
    });
  }

  return out.sort(
    (a, b) => b.score - a.score || b.result.rating - a.result.rating ||
      a.result.fastest_eta_minutes - b.result.fastest_eta_minutes || a.result.id.localeCompare(b.result.id),
  );
}

const RELAXABLE: ReadonlyArray<readonly [keyof SearchFilters, string]> = [
  ["maxEtaMinutes", "max_eta_minutes"], ["maxPrice", "max_price"], ["minSpice", "min_spice"],
  ["minRating", "min_rating"], ["cuisine", "cuisine"], ["vegOnly", "veg_only"], ["query", "query"],
];

/** When nothing matches, say which single filter is the blocker. Lets the agent explain instead of guessing. */
function explainEmpty(input: SearchInput): string[] {
  const hints: string[] = [];
  for (const [key, label] of RELAXABLE) {
    if (input.filters[key] === undefined) continue;
    const relaxed = { ...input.filters, [key]: undefined };
    const n = runSearch({ ...input, filters: relaxed }, "any").length;
    if (n > 0) hints.push(`Dropping ${label} would give ${n} restaurant${n === 1 ? "" : "s"}.`);
  }
  return hints;
}

export function searchRestaurants(input: SearchInput): SearchOutput {
  let notes: string[] = [];
  let all = runSearch(input, "all");
  if (all.length === 0 && input.filters.query) {
    const loose = runSearch(input, "any");
    if (loose.length > 0) {
      all = loose;
      notes.push(`No exact match for "${input.filters.query}"; showing the closest matches. Confirm with the user which one they mean.`);
    }
  }
  if (all.length === 0) {
    notes = [`No restaurants matched these filters.`, ...explainEmpty(input)];
  } else if (input.filters.query && all.every((r) => r.dishQueryMatches === 0)) {
    notes.push(`No dish names match "${input.filters.query}"; these results match restaurant or cuisine text only. Do not treat top_matches as matching the requested dish; ask whether the user wants alternatives.`);
  }
  const limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(input.filters.limit ?? DEFAULT_LIMIT)));
  const offset = Math.max(0, Math.floor(input.filters.offset ?? 0));
  const page = all.slice(offset, offset + limit).map(({ result }) => result);
  return { restaurants: page, total_matches: all.length, ...(notes.length ? { note: notes.join(" ") } : {}) };
}
