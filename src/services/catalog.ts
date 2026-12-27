// src/services/catalog.ts
// search_restaurants and get_menu: load rows, hand them to the pure search/menu logic.

import { eq, inArray } from "drizzle-orm";
import { carts, dishes, restaurants } from "@/db/schema";
import { resolveCity } from "@/domain/cities";
import { searchRestaurants, type SearchFilters, type SearchOutput } from "@/domain/catalog";
import { mergeExclusions } from "@/domain/cartRules";
import { DomainError } from "@/domain/errors";
import { buildMenu, type MenuOutput } from "@/domain/menu";
import type { UserRow } from "./auth";
import { locationFor, toDishRecord, toRestaurantFacts, type CommerceDeps } from "./loaders";

/** The user's active cart carries "no peanuts"-style constraints said earlier in the conversation. */
export async function sessionExclusions(deps: CommerceDeps, userId: string, extra?: readonly string[]): Promise<string[]> {
  const rows = await deps.db.select({ ex: carts.excludeAllergens }).from(carts).where(eq(carts.userId, userId)).limit(1);
  return mergeExclusions(rows[0]?.ex ?? [], extra);
}

export async function searchForUser(
  deps: CommerceDeps,
  user: UserRow,
  filters: SearchFilters,
  excludeAllergens?: readonly string[],
): Promise<SearchOutput> {
  const wantedCity = filters.city ? (resolveCity(filters.city) ?? filters.city.trim()) : user.city;
  const rs = wantedCity
    ? await deps.db.select().from(restaurants).where(eq(restaurants.city, wantedCity))
    : await deps.db.select().from(restaurants);
  const ds = rs.length
    ? await deps.db.select().from(dishes).where(inArray(dishes.restaurantId, rs.map((r) => r.id)))
    : [];
  return searchRestaurants({
    restaurants: rs.map(toRestaurantFacts),
    dishes: ds.map(toDishRecord),
    profile: { diet: user.diet, allergens: user.allergens },
    exclusions: await sessionExclusions(deps, user.id, excludeAllergens),
    userLoc: await locationFor(deps.db, user, wantedCity),
    userCity: user.city,
    filters,
  });
}

export async function menuForUser(
  deps: CommerceDeps,
  user: UserRow,
  restaurantId: string,
  excludeAllergens?: readonly string[],
): Promise<MenuOutput> {
  const rs = await deps.db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
  if (!rs[0]) {
    throw new DomainError("NOT_FOUND", `No restaurant with id ${restaurantId}.`, { hint: "Use search_restaurants to find valid ids." });
  }
  const ds = await deps.db.select().from(dishes).where(eq(dishes.restaurantId, restaurantId));
  return buildMenu({
    restaurant: toRestaurantFacts(rs[0]),
    dishes: ds.map(toDishRecord),
    profile: { diet: user.diet, allergens: user.allergens },
    exclusions: await sessionExclusions(deps, user.id, excludeAllergens),
    userLoc: await locationFor(deps.db, user, rs[0].city),
  });
}
