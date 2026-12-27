// src/domain/cities.ts
// The six Twiggy cities, with friendly aliases ("Bangalore" -> "Bengaluru").

export const CITIES = ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"] as const;
export type City = (typeof CITIES)[number];
export const DEFAULT_CITY: City = "Bengaluru";

const ALIASES = new Map<string, City>([
  ["bengaluru", "Bengaluru"], ["bangalore", "Bengaluru"], ["bengalooru", "Bengaluru"],
  ["chennai", "Chennai"], ["madras", "Chennai"],
  ["delhi", "Delhi"], ["new delhi", "Delhi"],
  ["hyderabad", "Hyderabad"],
  ["mumbai", "Mumbai"], ["bombay", "Mumbai"],
  ["pune", "Pune"], ["poona", "Pune"],
]);

export function resolveCity(input: string | null | undefined): City | null {
  if (!input) return null;
  return ALIASES.get(input.trim().toLowerCase().replace(/\s+/g, " ")) ?? null;
}
