// src/db/client.ts
// One small connection pool per serverless instance. `pg` (TCP) is used instead of an
// HTTP driver because place_order needs real transactions with row locks.

import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { env } from "@/lib/env";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const g = globalThis as unknown as { __twiggyDb?: Db };

export function getDb(): Db {
  if (!g.__twiggyDb) {
    const pool = new Pool({ connectionString: env().DATABASE_URL, max: 1, idleTimeoutMillis: 10_000 });
    g.__twiggyDb = drizzle(pool, { schema });
  }
  return g.__twiggyDb;
}
