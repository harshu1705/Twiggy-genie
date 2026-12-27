import { describe, it, expect } from "vitest";
import {
  cartEtaMinutes, centroid, etaMinutes, haversineKm, median, travelMinutes,
} from "../../src/domain/eta";

describe("haversineKm", () => {
  it("is zero for the same point", () => {
    expect(haversineKm({ lat: 12.9, lng: 77.6 }, { lat: 12.9, lng: 77.6 })).toBe(0);
  });
  it("one degree of latitude is about 111.19 km", () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111.19, 1);
  });
  it("is symmetric", () => {
    const a = { lat: 12.97, lng: 77.59 };
    const b = { lat: 13.08, lng: 80.27 };
    expect(haversineKm(a, b)).toBeCloseTo(haversineKm(b, a), 9);
  });
});

describe("travelMinutes / etaMinutes [CAT-03]", () => {
  it("applies road factor 1.3 and 25 km/h, rounded up", () => {
    expect(travelMinutes(5)).toBe(16); // 5*1.3/25*60 = 15.6
    expect(travelMinutes(10)).toBe(32); // 31.2
    expect(travelMinutes(1)).toBe(4); // 3.12
  });
  it("never goes below the 3 minute minimum", () => {
    expect(travelMinutes(0)).toBe(3);
  });
  it("rejects negative or NaN distance", () => {
    expect(() => travelMinutes(-1)).toThrow();
    expect(() => travelMinutes(Number.NaN)).toThrow();
  });
  it("ETA = prep + travel", () => {
    expect(etaMinutes(20, 5)).toBe(36);
  });
  it("rejects negative prep", () => {
    expect(() => etaMinutes(-1, 5)).toThrow();
  });
  it("cart ETA uses the slowest item", () => {
    expect(cartEtaMinutes([10, 25, 15], 5)).toBe(41);
  });
  it("cart ETA rejects an empty cart", () => {
    expect(() => cartEtaMinutes([], 5)).toThrow();
  });
});

describe("centroid / median", () => {
  it("centroid is the mean", () => {
    expect(centroid([{ lat: 10, lng: 20 }, { lat: 20, lng: 40 }])).toEqual({ lat: 15, lng: 30 });
  });
  it("centroid of nothing throws", () => {
    expect(() => centroid([])).toThrow();
  });
  it("median handles odd, even and unsorted input without mutating it", () => {
    const input = [30, 10, 20];
    expect(median(input)).toBe(20);
    expect(input).toEqual([30, 10, 20]);
    expect(median([10, 20])).toBe(15);
    expect(median([10, 15])).toBe(13); // 12.5 rounded UP
    expect(() => median([])).toThrow();
  });
});
