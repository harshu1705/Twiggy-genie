// Integration-test helpers: a fresh in-process Postgres (PGlite) with the real migrations applied.
// Prerequisite: run `npm run db:generate` once so the ./drizzle folder exists.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "@/db/client";
import * as schema from "@/db/schema";
import type { AuthDeps } from "@/services/auth";

export const PEPPER = "test-pepper-0123456789abcdef";

export async function createTestDb(): Promise<Db> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  return db as unknown as Db;
}

export const depsFor = (db: Db, now?: () => Date): AuthDeps => ({ db, pepper: PEPPER, now });
