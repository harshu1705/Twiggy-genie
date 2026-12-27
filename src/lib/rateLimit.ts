// src/lib/rateLimit.ts
// Fixed-window rate limiting stored in Postgres (no Redis on a free serverless stack).

import { lt, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { rateLimits } from "@/db/schema";
import { DomainError } from "@/domain/errors";
import { retryAfterSeconds, windowStart } from "./rateLimitCore";

export async function enforceRateLimit(
  db: Db,
  key: string,
  limit: number,
  windowSeconds: number,
  now: Date = new Date(),
): Promise<void> {
  const rows = await db
    .insert(rateLimits)
    .values({ key, windowStart: windowStart(now, windowSeconds), count: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.key, rateLimits.windowStart],
      set: { count: sql`${rateLimits.count} + 1` },
    })
    .returning({ count: rateLimits.count });

  // Housekeeping: occasionally drop windows older than a day.
  if (Math.random() < 0.01) {
    await db.delete(rateLimits).where(lt(rateLimits.windowStart, new Date(now.getTime() - 86_400_000)));
  }

  if (rows[0].count > limit) {
    const retry = retryAfterSeconds(now, windowSeconds);
    throw new DomainError("RATE_LIMITED", "Too many requests. Please slow down.", {
      hint: `Retry in ${retry} seconds.`,
      details: { retry_after_seconds: retry },
    });
  }
}
