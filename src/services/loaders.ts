// src/services/loaders.ts
// Small shared queries + row-to-domain converters used by the catalog, cart and order services.

import { eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { cities, dishes, restaurants } from "@/db/schema";
import { resolveCity } from "@/domain/cities";
import type { DishRecord, RestaurantFacts } from "@/domain/catalog";
import type { LatLng } from "@/domain/eta";
import { resolveUserLocation } from "@/domain/location";
import type { PreviewUser } from "@/domain/preview";
import type { UserRow } from "./auth";

export interface CommerceDeps {
  db: Db;
  now?: () => Date;
  stageSeconds?: number; // order simulator speed
}
export const clockOf = (d: { now?: () => Date }) => (d.now ?? (() => new Date()))();

export function toRestaurantFacts(r: typeof restaurants.$inferSelect): RestaurantFacts {
  return {
    id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, rating: r.rating, isOpen: r.isOpen,
    priceBand: r.priceBand, lat: r.lat, lng: r.lng, openHours: r.openHours,
  };
}

export function toDishRecord(d: typeof dishes.$inferSelect): DishRecord {
  return {
    id: d.id, restaurantId: d.restaurantId, name: d.name, vegType: d.vegType, jainFriendly: d.jainFriendly,
    allergens: d.allergens, spiceLevel: d.spiceLevel, price: d.price, prepMinutes: d.prepMinutes, rating: d.rating,
  };
}

export function toPreviewUser(u: UserRow): PreviewUser {
  return { diet: u.diet, allergens: u.allergens, defaultBudget: u.defaultBudget, city: u.city, address: u.address };
}

export async function loadRestaurant(db: Db, id: string): Promise<RestaurantFacts | null> {
  const rows = await db.select().from(restaurants).where(eq(restaurants.id, id)).limit(1);
  return rows[0] ? toRestaurantFacts(rows[0]) : null;
}

export async function loadDishMap(db: Db, ids: readonly string[]): Promise<Map<string, DishRecord>> {
  if (ids.length === 0) return new Map();
  const rows = await db.select().from(dishes).where(inArray(dishes.id, [...ids]));
  return new Map(rows.map((r) => [r.id, toDishRecord(r)]));
}

export async function cityCentroids(db: Db): Promise<Map<string, LatLng>> {
  const rows = await db.select().from(cities);
  return new Map(rows.map((r) => [r.name, { lat: r.lat, lng: r.lng }]));
}

/** Where delivery goes to/from. Own coordinates, else the user's city centre; for another city, that city's centre. */
export async function locationFor(db: Db, user: UserRow, targetCity: string | null | undefined): Promise<LatLng | null> {
  const centroids = await cityCentroids(db);
  const wanted = targetCity ? (resolveCity(targetCity) ?? targetCity) : user.city;
  if (!wanted || wanted === user.city) return resolveUserLocation(user, centroids);
  return centroids.get(wanted) ?? null;
}
