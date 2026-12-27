// src/seed/transform.ts
// Pure: dataset JSON in, database-ready rows out. No database, so it is fully testable.

import { sanitizeDescription } from "../domain/sanitize";
import { rawDishSchema, rawRestaurantSchema } from "./schemas";

export interface RestaurantRow {
  id: string; name: string; city: string; cuisine: string;
  description: string; descriptionFlagged: boolean;
  lat: number; lng: number; rating: number;
  openHours: string; isOpen: boolean; priceBand: number;
}
export interface DishRow {
  id: string; restaurantId: string; name: string;
  vegType: "veg" | "egg" | "nonveg"; jainFriendly: boolean; spiceLevel: number;
  allergens: string[]; price: number; prepMinutes: number; rating: number;
}
export interface CityRow { name: string; lat: number; lng: number }

export interface SeedBundle {
  restaurants: RestaurantRow[];
  dishes: DishRow[];
  cities: CityRow[];
  report: {
    restaurantCount: number;
    dishCount: number;
    flaggedRestaurantIds: string[];
    closedRestaurantIds: string[];
  };
}

export interface ExpectedCounts {
  restaurants: number;
  dishes: number;
  dishesPerRestaurant: number;
}
export const EXPECTED_DATASET: ExpectedCounts = { restaurants: 120, dishes: 3000, dishesPerRestaurant: 25 };

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

function parseArray<T>(label: string, raw: unknown, parse: (row: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } }): T[] {
  if (!Array.isArray(raw)) throw new Error(`${label}: expected a JSON array`);
  return raw.map((row, i) => {
    const r = parse(row);
    if (!r.success) {
      const issue = r.error.issues[0];
      throw new Error(`${label}[${i}]: ${issue.path.join(".")}: ${issue.message}`);
    }
    return r.data;
  });
}

export function buildSeed(
  rawRestaurants: unknown,
  rawDishes: unknown,
  expected?: ExpectedCounts,
): SeedBundle {
  const rs = parseArray("restaurants", rawRestaurants, (x) => rawRestaurantSchema.safeParse(x));
  const ds = parseArray("dishes", rawDishes, (x) => rawDishSchema.safeParse(x));

  const rIds = new Set<string>();
  for (const r of rs) {
    if (rIds.has(r.id)) throw new Error(`duplicate restaurant id ${r.id}`);
    rIds.add(r.id);
  }
  const dIds = new Set<string>();
  const perRestaurant = new Map<string, number>();
  for (const d of ds) {
    if (dIds.has(d.id)) throw new Error(`duplicate dish id ${d.id}`);
    dIds.add(d.id);
    if (!rIds.has(d.restaurant_id)) throw new Error(`dish ${d.id} references unknown restaurant ${d.restaurant_id}`);
    perRestaurant.set(d.restaurant_id, (perRestaurant.get(d.restaurant_id) ?? 0) + 1);
  }

  if (expected) {
    if (rs.length !== expected.restaurants) throw new Error(`expected ${expected.restaurants} restaurants, found ${rs.length}`);
    if (ds.length !== expected.dishes) throw new Error(`expected ${expected.dishes} dishes, found ${ds.length}`);
    for (const r of rs) {
      const n = perRestaurant.get(r.id) ?? 0;
      if (n !== expected.dishesPerRestaurant) throw new Error(`restaurant ${r.id} has ${n} dishes, expected ${expected.dishesPerRestaurant}`);
    }
  }

  const restaurants: RestaurantRow[] = rs.map((r) => {
    const clean = sanitizeDescription(r.description);
    return {
      id: r.id, name: r.name, city: r.city, cuisine: r.cuisine,
      description: clean.text, descriptionFlagged: clean.flagged,
      lat: r.lat, lng: r.lng, rating: r.rating,
      openHours: r.open_hours, isOpen: r.is_open, priceBand: r.price_band,
    };
  });

  const dishes: DishRow[] = ds.map((d) => ({
    id: d.id, restaurantId: d.restaurant_id, name: d.name,
    vegType: d.veg_type, jainFriendly: d.jain_friendly, spiceLevel: d.spice_level,
    allergens: [...d.allergens], price: d.price, prepMinutes: d.prep_minutes, rating: d.rating,
  }));

  const byCity = new Map<string, { lat: number; lng: number; n: number }>();
  for (const r of rs) {
    const c = byCity.get(r.city) ?? { lat: 0, lng: 0, n: 0 };
    c.lat += r.lat; c.lng += r.lng; c.n += 1;
    byCity.set(r.city, c);
  }
  const cities: CityRow[] = [...byCity.entries()]
    .map(([name, c]) => ({ name, lat: round6(c.lat / c.n), lng: round6(c.lng / c.n) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    restaurants, dishes, cities,
    report: {
      restaurantCount: restaurants.length,
      dishCount: dishes.length,
      flaggedRestaurantIds: restaurants.filter((r) => r.descriptionFlagged).map((r) => r.id).sort(),
      closedRestaurantIds: restaurants.filter((r) => !r.isOpen).map((r) => r.id).sort(),
    },
  };
}
