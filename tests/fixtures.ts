// Small synthetic world used by the unit tests.
import type { DishRecord, RestaurantFacts } from "../src/domain/catalog";

export const rest = (o: Partial<RestaurantFacts> & { id: string }): RestaurantFacts => ({
  name: `Place ${o.id}`, city: "Pune", cuisine: "Biryani", rating: 4, isOpen: true, priceBand: 2,
  lat: 18.52, lng: 73.85, openHours: "10:00-23:00", ...o,
});

export const dish = (o: Partial<DishRecord> & { id: string; restaurantId: string }): DishRecord => ({
  name: `Dish ${o.id}`, vegType: "veg", jainFriendly: false, allergens: [],
  spiceLevel: 2, price: 200, prepMinutes: 20, rating: 4, ...o,
});

export const R1 = rest({ id: "R1", name: "Spice Garden 1", rating: 4.5 });
export const R2 = rest({ id: "R2", name: "Tandoor Nights", cuisine: "North Indian", rating: 3.9, lat: 18.6 });
export const R3 = rest({ id: "R3", name: "Closed Corner", rating: 4.9, isOpen: false });
export const R4 = rest({ id: "R4", name: "Wok Street", city: "Mumbai", cuisine: "Chinese", rating: 4, lat: 19.07, lng: 72.87 });

export const DISHES: DishRecord[] = [
  dish({ id: "D1", restaurantId: "R1", name: "Veg Biryani", price: 200, spiceLevel: 3, prepMinutes: 20, allergens: ["dairy"], rating: 4.2 }),
  dish({ id: "D2", restaurantId: "R1", name: "Chicken Biryani", vegType: "nonveg", price: 320, spiceLevel: 4, prepMinutes: 25, rating: 4.6 }),
  dish({ id: "D3", restaurantId: "R1", name: "Peanut Chaat", price: 90, spiceLevel: 1, prepMinutes: 10, allergens: ["peanut"], rating: 4.0 }),
  dish({ id: "D4", restaurantId: "R1", name: "Egg Curry", vegType: "egg", price: 150, spiceLevel: 2, prepMinutes: 15, allergens: ["egg"], rating: 4.1 }),
  dish({ id: "D5", restaurantId: "R2", name: "Paneer Tikka", price: 250, spiceLevel: 2, prepMinutes: 15, allergens: ["dairy"], jainFriendly: true, rating: 4.3 }),
  dish({ id: "D6", restaurantId: "R2", name: "Dal Makhani", price: 180, spiceLevel: 1, prepMinutes: 12, allergens: ["dairy"], rating: 4.0 }),
  dish({ id: "D7", restaurantId: "R3", name: "Closed Special", price: 100, prepMinutes: 10 }),
  dish({ id: "D8", restaurantId: "R4", name: "Veg Noodles", price: 150, spiceLevel: 2, prepMinutes: 18, allergens: ["gluten", "soy"] }),
];
export const ALL_RESTAURANTS = [R1, R2, R3, R4];
