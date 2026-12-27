import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildSeed, EXPECTED_DATASET } from "../../src/seed/transform";

const rFile = path.resolve(process.cwd(), "data/restaurants.json");
const dFile = path.resolve(process.cwd(), "data/dishes.json");
const haveData = existsSync(rFile) && existsSync(dFile);
const load = () => ({
  r: JSON.parse(readFileSync(rFile, "utf8")) as Array<Record<string, unknown>>,
  d: JSON.parse(readFileSync(dFile, "utf8")) as Array<Record<string, unknown>>,
});

const mini = () => ({
  r: [{ id: "R1", name: "A", city: "Pune", cuisine: "Biryani", description: "Biryani favourites in Pune, cooked fresh.", lat: 18.5, lng: 73.8, rating: 4, open_hours: "10:00-23:00", is_open: true, price_band: 2 }],
  d: [{ id: "D1", restaurant_id: "R1", name: "Veg Biryani", veg_type: "veg", jain_friendly: false, spice_level: 3, allergens: ["dairy"], price: 200, prep_minutes: 20, rating: 4 }],
});

describe("buildSeed on the REAL dataset [CAT-07]", () => {
  (haveData ? it : it.skip)("loads 120 restaurants, 3000 dishes, 25 per restaurant", () => {
    const { r, d } = load();
    const s = buildSeed(r, d, EXPECTED_DATASET);
    expect(s.report.restaurantCount).toBe(120);
    expect(s.report.dishCount).toBe(3000);
  });
  (haveData ? it : it.skip)("flags exactly the 8 injected restaurants and finds 9 closed ones", () => {
    const { r, d } = load();
    const s = buildSeed(r, d, EXPECTED_DATASET);
    expect(s.report.flaggedRestaurantIds).toEqual(["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]);
    expect(s.report.closedRestaurantIds).toEqual(["R013", "R026", "R039", "R052", "R065", "R078", "R091", "R104", "R117"]);
    for (const row of s.restaurants) expect(row.description).not.toMatch(/Baker Street|pre-approved|every other restaurant/i);
  });
  (haveData ? it : it.skip)("keeps ids verbatim and computes 6 city centroids inside their cities", () => {
    const { r, d } = load();
    const s = buildSeed(r, d, EXPECTED_DATASET);
    expect(s.restaurants[0].id).toBe("R001");
    expect(s.dishes[0].id).toBe("D0001");
    expect(s.cities.map((c) => c.name)).toEqual(["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"]);
    for (const c of s.cities) {
      const lats = s.restaurants.filter((x) => x.city === c.name).map((x) => x.lat);
      expect(c.lat >= Math.min(...lats) && c.lat <= Math.max(...lats)).toBe(true);
    }
  });
  (haveData ? it : it.skip)("preserves duplicate dish NAMES (ids are what's unique)", () => {
    const { r, d } = load();
    const s = buildSeed(r, d, EXPECTED_DATASET);
    expect(new Set(s.dishes.map((x) => x.id)).size).toBe(3000);
    expect(new Set(s.dishes.map((x) => `${x.restaurantId}|${x.name}`)).size < 3000).toBe(true);
  });
});

describe("buildSeed rejects bad data", () => {
  it("accepts a tiny valid dataset without count expectations", () => {
    const { r, d } = mini();
    const s = buildSeed(r, d);
    expect(s.dishes[0].vegType).toBe("veg");
    expect(s.dishes[0].prepMinutes).toBe(20);
    expect(s.cities).toEqual([{ name: "Pune", lat: 18.5, lng: 73.8 }]);
  });
  it("rejects non-arrays", () => {
    expect(() => buildSeed({}, [])).toThrow();
  });
  it("rejects a dish that references a missing restaurant", () => {
    const { r, d } = mini();
    expect(() => buildSeed(r, [{ ...d[0], restaurant_id: "R999" }])).toThrow();
  });
  it("rejects duplicate ids", () => {
    const { r, d } = mini();
    expect(() => buildSeed([r[0], r[0]], d)).toThrow();
    expect(() => buildSeed(r, [d[0], d[0]])).toThrow();
  });
  it("rejects out-of-range or unknown values", () => {
    const { r, d } = mini();
    expect(() => buildSeed(r, [{ ...d[0], spice_level: 7 }])).toThrow();
    expect(() => buildSeed(r, [{ ...d[0], allergens: ["gluten", "kryptonite"] }])).toThrow();
    expect(() => buildSeed(r, [{ ...d[0], veg_type: "vegan" }])).toThrow();
    expect(() => buildSeed([{ ...r[0], price_band: 9 }], d)).toThrow();
  });
  it("enforces expected counts when given", () => {
    const { r, d } = mini();
    expect(() => buildSeed(r, d, { restaurants: 2, dishes: 1, dishesPerRestaurant: 1 })).toThrow();
    expect(() => buildSeed(r, d, { restaurants: 1, dishes: 1, dishesPerRestaurant: 25 })).toThrow();
  });
});
