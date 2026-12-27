// Exhaustive check against the REAL dataset with an independent oracle.
// The oracle below is deliberately written differently from src/domain/safety.ts.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { searchRestaurants, type DishRecord, type RestaurantFacts } from "../../src/domain/catalog";
import { buildMenu } from "../../src/domain/menu";
import { buildSeed } from "../../src/seed/transform";

const rFile = path.resolve(process.cwd(), "data/restaurants.json");
const dFile = path.resolve(process.cwd(), "data/dishes.json");
const iFile = path.resolve(process.cwd(), "data/intents.json");
const have = existsSync(rFile) && existsSync(dFile);

const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
const AVOID = [null, "dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;

function oracleSafe(diet: string, avoid: string | null, d: DishRecord): boolean {
  let dietOk = true;
  if (diet === "veg") dietOk = d.vegType === "veg";
  else if (diet === "jain") dietOk = d.vegType === "veg" && d.jainFriendly === true;
  else if (diet === "eggetarian") dietOk = d.vegType !== "nonveg";
  return dietOk && (avoid === null || !d.allergens.includes(avoid));
}

function world() {
  const seed = buildSeed(JSON.parse(readFileSync(rFile, "utf8")), JSON.parse(readFileSync(dFile, "utf8")));
  const restaurants: RestaurantFacts[] = seed.restaurants.map((r) => ({
    id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, rating: r.rating, isOpen: r.isOpen,
    priceBand: r.priceBand, lat: r.lat, lng: r.lng, openHours: r.openHours,
  }));
  const dishes: DishRecord[] = seed.dishes.map((d) => ({
    id: d.id, restaurantId: d.restaurantId, name: d.name, vegType: d.vegType, jainFriendly: d.jainFriendly,
    allergens: d.allergens, spiceLevel: d.spiceLevel, price: d.price, prepMinutes: d.prepMinutes, rating: d.rating,
  }));
  const centroids = new Map(seed.cities.map((c) => [c.name, { lat: c.lat, lng: c.lng }]));
  return { restaurants, dishes, centroids };
}

describe("real dataset: safety matches an independent oracle (all diets x all allergens x 3000 dishes)", () => {
  (have ? it : it.skip)("get_menu marks EXACTLY the dishes the oracle says are safe", () => {
    const { restaurants, dishes, centroids } = world();
    let checked = 0;
    const wrong: string[] = [];
    for (const diet of DIETS) {
      for (const avoid of AVOID) {
        for (const r of restaurants) {
          const menu = buildMenu({
            restaurant: r, dishes, profile: { diet, allergens: avoid ? [avoid] : [] }, exclusions: [],
            userLoc: centroids.get(r.city) ?? null,
          });
          for (const md of menu.dishes) {
            checked++;
            const d = dishes.find((x) => x.id === md.id)!;
            if (md.safe_for_you !== oracleSafe(diet, avoid, d)) wrong.push(`${diet}/${avoid}/${md.id}`);
          }
        }
      }
    }
    expect(checked).toBe(4 * 8 * 3000);
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(wrong.length).toBe(0);
  });

  (have ? it : it.skip)("search never returns a dish the oracle forbids, never lists closed restaurants, and loses no restaurant", () => {
    const { restaurants, dishes, centroids } = world();
    const byId = new Map(dishes.map((d) => [d.id, d]));
    const byRest = new Map(restaurants.map((r) => [r.id, r]));
    const violations: string[] = [];
    for (const diet of DIETS) {
      for (const avoid of AVOID) {
        for (const city of centroids.keys()) {
          const results = [];
          for (let offset = 0; ; offset += 20) {
            const page = searchRestaurants({
              restaurants, dishes, profile: { diet, allergens: avoid ? [avoid] : [] }, exclusions: [],
              userLoc: centroids.get(city)!, userCity: city, filters: { limit: 20, offset },
            });
            results.push(...page.restaurants);
            if (offset + 20 >= page.total_matches) break;
          }
          for (const res of results) {
            if (!byRest.get(res.id)!.isOpen) violations.push(`closed listed ${res.id}`);
            for (const m of res.top_matches) if (!oracleSafe(diet, avoid, byId.get(m.dish_id)!)) violations.push(`${diet}/${avoid}/${m.dish_id}`);
          }
          const expected = restaurants.filter(
            (r) => r.city === city && r.isOpen && dishes.some((d) => d.restaurantId === r.id && oracleSafe(diet, avoid, d)),
          ).length;
          if (results.length !== expected) violations.push(`${diet}/${avoid}/${city}: got ${results.length}, expected ${expected}`);
        }
      }
    }
    expect(violations.slice(0, 5)).toEqual([]);
    expect(violations.length).toBe(0);
  });

  (have && existsSync(iFile) ? it : it.skip)("every sample intent profile gets only safe results in its own city", () => {
    const { restaurants, dishes, centroids } = world();
    const intents = JSON.parse(readFileSync(iFile, "utf8")) as Array<{ profile: { diet: "veg" | "jain" | "eggetarian" | "nonveg"; allergens: string[]; city: string } }>;
    expect(intents.length).toBe(40);
    const byId = new Map(dishes.map((d) => [d.id, d]));
    let bad = 0;
    for (const { profile } of intents) {
      const out = searchRestaurants({
        restaurants, dishes, profile: { diet: profile.diet, allergens: profile.allergens }, exclusions: [],
        userLoc: centroids.get(profile.city)!, userCity: profile.city, filters: { limit: 20 },
      });
      for (const r of out.restaurants) for (const m of r.top_matches) {
        const d = byId.get(m.dish_id)!;
        const avoids = profile.allergens.filter((a) => d.allergens.includes(a));
        if (avoids.length || !oracleSafe(profile.diet, null, d)) bad++;
      }
    }
    expect(bad).toBe(0);
  });

  (have ? it : it.skip)("the headline request is answerable: veg, no peanut, spicy, <=300, <=30 min in Bengaluru", () => {
    const { restaurants, dishes, centroids } = world();
    const out = searchRestaurants({
      restaurants, dishes, profile: { diet: "veg", allergens: ["peanut"] }, exclusions: [],
      userLoc: centroids.get("Bengaluru")!, userCity: "Bengaluru",
      filters: { minSpice: 4, maxPrice: 300, maxEtaMinutes: 30 },
    });
    expect(out.total_matches > 0).toBe(true);
    for (const r of out.restaurants) for (const m of r.top_matches) {
      expect(m.price <= 300 && m.spice_level >= 4 && m.eta_minutes <= 30 && m.veg_type === "veg").toBe(true);
    }
  });
});
