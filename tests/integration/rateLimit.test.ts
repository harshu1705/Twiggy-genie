import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { enforceRateLimit } from "@/lib/rateLimit";
import { createTestDb } from "./helpers";

describe("rate limiter (real SQL via PGlite)", () => {
  let db: Db;
  beforeAll(async () => {
    db = await createTestDb();
  });
  const t0 = new Date("2026-12-23T10:00:10Z");

  it("allows up to the limit, then blocks with a retry hint", async () => {
    await enforceRateLimit(db, "k1", 2, 60, t0);
    await enforceRateLimit(db, "k1", 2, 60, t0);
    try {
      await enforceRateLimit(db, "k1", 2, 60, t0);
      throw new Error("should have been blocked");
    } catch (e) {
      expect((e as { code?: string }).code).toBe("RATE_LIMITED");
      expect((e as { details?: { retry_after_seconds?: number } }).details?.retry_after_seconds).toBe(50);
    }
  });
  it("keys are independent", async () => {
    await enforceRateLimit(db, "k2", 1, 60, t0);
    await enforceRateLimit(db, "k3", 1, 60, t0);
  });
  it("the next window starts fresh", async () => {
    await enforceRateLimit(db, "k4", 1, 60, t0);
    await enforceRateLimit(db, "k4", 1, 60, new Date("2026-12-23T10:01:05Z"));
  });
});
