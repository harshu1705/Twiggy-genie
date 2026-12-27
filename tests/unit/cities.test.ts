import { describe, it, expect } from "vitest";
import { CITIES, resolveCity } from "../../src/domain/cities";
import { resolveUserLocation, defaultAddress } from "../../src/domain/location";

describe("resolveCity", () => {
  it("resolves canonical names case-insensitively", () => {
    for (const c of CITIES) expect(resolveCity(c.toUpperCase())).toBe(c);
  });
  it("resolves aliases and messy spacing", () => {
    expect(resolveCity("Bangalore")).toBe("Bengaluru");
    expect(resolveCity("  new   delhi ")).toBe("Delhi");
    expect(resolveCity("Bombay")).toBe("Mumbai");
    expect(resolveCity("Madras")).toBe("Chennai");
  });
  it("returns null for unknown or empty", () => {
    expect(resolveCity("Atlantis")).toBe(null);
    expect(resolveCity("")).toBe(null);
    expect(resolveCity(null)).toBe(null);
    expect(resolveCity("constructor")).toBe(null);
  });
});

describe("resolveUserLocation [ASM-01]", () => {
  const centroids = new Map([["Pune", { lat: 18.5, lng: 73.8 }]]);
  it("prefers the user's own coordinates", () => {
    expect(resolveUserLocation({ lat: 1, lng: 2, city: "Pune" }, centroids)).toEqual({ lat: 1, lng: 2 });
  });
  it("falls back to the city centroid when coordinates are incomplete", () => {
    expect(resolveUserLocation({ lat: 1, lng: null, city: "Pune" }, centroids)).toEqual({ lat: 18.5, lng: 73.8 });
    expect(resolveUserLocation({ lat: null, lng: null, city: "Pune" }, centroids)).toEqual({ lat: 18.5, lng: 73.8 });
  });
  it("is null when nothing is known", () => {
    expect(resolveUserLocation({ lat: null, lng: null, city: "Atlantis" }, centroids)).toBe(null);
    expect(resolveUserLocation({ lat: null, lng: null, city: null }, centroids)).toBe(null);
  });
  it("builds a default address from the city", () => {
    expect(defaultAddress("Pune")).toBe("Twiggy delivery address, Pune");
    expect(defaultAddress(null)).toBe("Twiggy delivery address, India");
  });
});
