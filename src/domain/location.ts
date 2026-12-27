// src/domain/location.ts
// Where is the user? [ASM-01] Their own coordinates if they gave both,
// otherwise the centre of their city, otherwise unknown.

import type { LatLng } from "./eta";

export function resolveUserLocation(
  user: { lat: number | null; lng: number | null; city: string | null },
  cityCentroids: ReadonlyMap<string, LatLng>,
): LatLng | null {
  if (user.lat !== null && user.lng !== null) return { lat: user.lat, lng: user.lng };
  if (user.city) return cityCentroids.get(user.city) ?? null;
  return null;
}

export function defaultAddress(city: string | null | undefined): string {
  return `Twiggy delivery address, ${city ?? "India"}`;
}
