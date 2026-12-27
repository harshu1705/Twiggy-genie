import { describe, it, expect } from "vitest";
import {
  STATUS_FLOW, buildTimeline, canCancel, etaRemainingMinutes, statusAt, transitionsReached,
  type LifecycleParams, type OrderStatus,
} from "../../src/domain/lifecycle";

const placedAt = new Date("2026-12-23T10:00:00Z");
const at = (sec: number) => new Date(placedAt.getTime() + sec * 1000);
const base = (sec: number, extra: Partial<LifecycleParams> = {}): LifecycleParams => ({
  placedAt, now: at(sec), prepMinutes: 20, travelMinutes: 20, stageSeconds: 20, ...extra,
});

describe("buildTimeline [CAT-05]", () => {
  it("20 min prep, 20 min travel, 20s stages", () => {
    expect(buildTimeline(20, 20, 20)).toEqual({
      PLACED: 0, ACCEPTED: 20, PREPARING: 40, OUT_FOR_DELIVERY: 80, DELIVERED: 120,
    });
  });
  it("clamps very short and very long stages", () => {
    expect(buildTimeline(1, 1, 20).OUT_FOR_DELIVERY).toBe(60); // prep stage min = 20s
    expect(buildTimeline(1000, 20, 20).OUT_FOR_DELIVERY).toBe(40 + 120); // prep stage max = 120s
  });
});

describe("statusAt", () => {
  it("moves through every stage at the right second", () => {
    const cases: Array<[number, OrderStatus]> = [
      [0, "PLACED"], [19.9, "PLACED"], [20, "ACCEPTED"], [39, "ACCEPTED"], [40, "PREPARING"],
      [79, "PREPARING"], [80, "OUT_FOR_DELIVERY"], [119, "OUT_FOR_DELIVERY"], [120, "DELIVERED"],
    ];
    for (const [sec, status] of cases) expect(statusAt(base(sec))).toBe(status);
  });
  it("stays DELIVERED forever", () => {
    expect(statusAt(base(60 * 60 * 24 * 3650))).toBe("DELIVERED");
  });
  it("treats a clock before placement as PLACED", () => {
    expect(statusAt(base(-30))).toBe("PLACED");
  });
  it("is CANCELLED only from the cancellation moment onwards", () => {
    const cancelledAt = at(30);
    expect(statusAt(base(25, { cancelledAt }))).toBe("ACCEPTED");
    expect(statusAt(base(31, { cancelledAt }))).toBe("CANCELLED");
    expect(statusAt(base(5000, { cancelledAt }))).toBe("CANCELLED");
  });
  it("is monotonic and never skips a stage (checked every second)", () => {
    let prev = 0;
    for (let s = 0; s <= 200; s++) {
      const idx = STATUS_FLOW.indexOf(statusAt(base(s)) as (typeof STATUS_FLOW)[number]);
      expect(idx >= prev).toBe(true);
      expect(idx - prev <= 1).toBe(true);
      prev = idx;
    }
  });
});

describe("transitionsReached", () => {
  it("lists every stage reached with its timestamp", () => {
    const t = transitionsReached(base(85));
    expect(t.map((x) => x.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"]);
    expect(t[1].at.getTime()).toBe(at(20).getTime());
  });
  it("stops at cancellation", () => {
    const t = transitionsReached(base(100, { cancelledAt: at(30) }));
    expect(t.map((x) => x.status)).toEqual(["PLACED", "ACCEPTED"]);
  });
});

describe("canCancel [CAT-06]", () => {
  it("only PLACED and ACCEPTED", () => {
    expect(canCancel("PLACED")).toBe(true);
    expect(canCancel("ACCEPTED")).toBe(true);
    for (const s of ["PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"] as const) {
      expect(canCancel(s)).toBe(false);
    }
  });
});

describe("etaRemainingMinutes", () => {
  const eta = (sec: number, extra: Partial<LifecycleParams> = {}) =>
    etaRemainingMinutes({ ...base(sec, extra), etaMinutes: 36 });
  it("starts at the full ETA, halves at the midpoint, ends at 0", () => {
    expect(eta(0)).toBe(36);
    expect(eta(60)).toBe(18);
    expect(eta(119)).toBe(1);
    expect(eta(120)).toBe(0);
  });
  it("is 0 when cancelled", () => {
    expect(eta(50, { cancelledAt: at(10) })).toBe(0);
  });
  it("never increases over time", () => {
    let prev = Infinity;
    for (let s = 0; s <= 150; s++) {
      const v = eta(s);
      expect(v <= prev).toBe(true);
      prev = v;
    }
  });
});
