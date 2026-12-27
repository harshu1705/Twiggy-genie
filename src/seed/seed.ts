// src/seed/seed.ts
// Idempotent loader: running it twice leaves exactly the same rows (upsert by id).

import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { cities, dishes, restaurants } from "@/db/schema";
import type { SeedBundle } from "./transform";

const ex = (column: string) => sql.raw(`excluded."${column}"`);

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function seedDatabase(db: Db, bundle: SeedBundle): Promise<void> {
  await db.transaction(async (tx) => {
    for (const rows of chunk(bundle.cities, 100)) {
      await tx.insert(cities).values(rows).onConflictDoUpdate({
        target: cities.name,
        set: { lat: ex("lat"), lng: ex("lng") },
      });
    }
    for (const rows of chunk(bundle.restaurants, 100)) {
      await tx.insert(restaurants).values(rows).onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: ex("name"), city: ex("city"), cuisine: ex("cuisine"),
          description: ex("description"), descriptionFlagged: ex("description_flagged"),
          lat: ex("lat"), lng: ex("lng"), rating: ex("rating"),
          openHours: ex("open_hours"), isOpen: ex("is_open"), priceBand: ex("price_band"),
        },
      });
    }
    for (const rows of chunk(bundle.dishes, 500)) {
      await tx.insert(dishes).values(rows).onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: ex("restaurant_id"), name: ex("name"), vegType: ex("veg_type"),
          jainFriendly: ex("jain_friendly"), spiceLevel: ex("spice_level"), allergens: ex("allergens"),
          price: ex("price"), prepMinutes: ex("prep_minutes"), rating: ex("rating"),
        },
      });
    }
  });
}
