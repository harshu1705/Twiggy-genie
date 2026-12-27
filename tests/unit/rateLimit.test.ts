import { describe, it, expect } from "vitest";
import { retryAfterSeconds, windowStart } from "../../src/lib/rateLimitCore";

describe("rate limit windows", () => {
  const t = (s: string) => new Date(`2026-12-23T10:${s}Z`);
  it("aligns to fixed windows", () => {
    expect(windowStart(t("00:45"), 60).toISOString()).toBe("2026-12-23T10:00:00.000Z");
    expect(windowStart(t("01:00"), 60).toISOString()).toBe("2026-12-23T10:01:00.000Z");
    expect(windowStart(t("07:30"), 300).toISOString()).toBe("2026-12-23T10:05:00.000Z");
  });
  it("reports seconds until the window resets (at least 1)", () => {
    expect(retryAfterSeconds(t("00:45"), 60)).toBe(15);
    expect(retryAfterSeconds(t("00:59"), 60)).toBe(1);
    expect(retryAfterSeconds(t("01:00"), 60)).toBe(60);
  });
});
