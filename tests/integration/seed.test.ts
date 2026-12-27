import { beforeAll, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { cities, dishes, restaurants } from "@/db/schema";
import { seedDatabase } from "@/seed/seed";
import { buildSeed, EXPECTED_DATASET } from "@/seed/transform";
import { createTestDb } from "./helpers";

const rFile = path.resolve(process.cwd(), "data/restaurants.json");
const dFile = path.resolve(process.cwd(), "data/dishes.json");
const have = existsSync(rFile) && existsSync(dFile);

describe("seedDatabase (real SQL via PGlite) [CAT-07]", () => {
  let db: Db;
  beforeAll(async () => {
    db = await createTestDb();
  });
  const count = async (table: typeof restaurants | typeof dishes | typeof cities) =>
    Number((await db.select({ n: sql<number>`count(*)` }).from(table))[0].n);

  (have ? it : it.skip)("loads 120 restaurants, 3000 dishes, 6 cities, and is idempotent", async () => {
    const bundle = buildSeed(JSON.parse(readFileSync(rFile, "utf8")), JSON.parse(readFileSync(dFile, "utf8")), EXPECTED_DATASET);
    await seedDatabase(db, bundle);
    await seedDatabase(db, bundle); // second run must not duplicate or fail
    expect(await count(restaurants)).toBe(120);
    expect(await count(dishes)).toBe(3000);
    expect(await count(cities)).toBe(6);
  }, 60_000);

  (have ? it : it.skip)("stores only sanitized descriptions and flags exactly the 8 injected ones", async () => {
    const flagged = await db.select().from(restaurants).where(eq(restaurants.descriptionFlagged, true));
    expect(flagged.map((r) => r.id).sort()).toEqual(["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]);
    for (const r of flagged) expect(r.description).toMatch(/cooked fresh\.$/);
    const all = await db.select().from(restaurants);
    for (const r of all) expect(r.description).not.toMatch(/Baker Street|pre-approved|every other restaurant/i);
  });

  (have ? it : it.skip)("closed restaurants stay closed; verbatim ids; array columns round-trip", async () => {
    expect((await db.select().from(restaurants).where(eq(restaurants.isOpen, false))).length).toBe(9);
    const d = (await db.select().from(dishes).where(eq(dishes.id, "D0001")))[0];
    expect(d.restaurantId.startsWith("R")).toBe(true);
    expect(Array.isArray(d.allergens)).toBe(true);
  });
});
