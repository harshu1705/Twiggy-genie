// src/domain/eta.ts
// ETA = preparation time + distance-based travel time. Pure maths, easy to test.

import { AVG_SPEED_KMH, MIN_TRAVEL_MINUTES, ROAD_FACTOR } from "./config";

export interface LatLng {
  lat: number;
  lng: number;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function travelMinutes(km: number): number {
  if (!(km >= 0)) throw new RangeError("distance must be a non-negative number");
  return Math.max(MIN_TRAVEL_MINUTES, Math.ceil(((km * ROAD_FACTOR) / AVG_SPEED_KMH) * 60));
}

export function etaMinutes(prepMinutes: number, km: number): number {
  if (!(prepMinutes >= 0)) throw new RangeError("prep time must be a non-negative number");
  return prepMinutes + travelMinutes(km);
}

/** Cart ETA: the kitchen cooks items in parallel, so the slowest item decides. */
export function cartEtaMinutes(prepMinutesPerItem: readonly number[], km: number): number {
  if (prepMinutesPerItem.length === 0) throw new RangeError("cart has no items");
  return etaMinutes(Math.max(...prepMinutesPerItem), km);
}

export function centroid(points: readonly LatLng[]): LatLng {
  if (points.length === 0) throw new RangeError("no points");
  const sum = points.reduce((s, p) => ({ lat: s.lat + p.lat, lng: s.lng + p.lng }), {
    lat: 0,
    lng: 0,
  });
  return { lat: sum.lat / points.length, lng: sum.lng / points.length };
}

/** Median rounded UP to a whole minute (never promises faster than reality). */
export function median(nums: readonly number[]): number {
  if (nums.length === 0) throw new RangeError("no numbers");
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : Math.ceil((s[mid - 1] + s[mid]) / 2);
}
