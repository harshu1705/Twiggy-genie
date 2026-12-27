// src/domain/menu.ts
// get_menu: every dish, each marked safe/unsafe FOR THIS USER, with plain-language reasons.

import type { DishRecord, RestaurantFacts } from "./catalog";
import type { VegType } from "./diet";
import { haversineKm, travelMinutes, type LatLng } from "./eta";
import { evaluateDish, type SafetyProfile, type SafetyReason } from "./safety";

export function describeReason(r: SafetyReason): string {
  switch (r.kind) {
    case "ALLERGEN": return `contains ${r.allergen}`;
    case "DIET": return r.diet === "jain" ? "not Jain-friendly" : `not suitable for a ${r.diet} diet`;
    case "NAME_TAG_MISMATCH": return r.detail;
  }
}

export interface MenuDish {
  id: string; name: string; veg_type: VegType; jain_friendly: boolean; spice_level: number;
  allergens: string[]; price: number; prep_minutes: number; rating: number;
  eta_minutes: number; safe_for_you: boolean; unsafe_reasons: string[];
}
export interface MenuOutput {
  restaurant: { id: string; name: string; city: string; cuisine: string; rating: number; is_open: boolean; price_band: number; distance_km: number | null };
  dishes: MenuDish[];
  safe_dish_count: number;
}

export function buildMenu(args: {
  restaurant: RestaurantFacts; dishes: readonly DishRecord[]; profile: SafetyProfile;
  exclusions: readonly string[]; userLoc: LatLng | null;
}): MenuOutput {
  const km = args.userLoc ? haversineKm(args.userLoc, args.restaurant) : null;
  const travel = travelMinutes(km ?? 5);
  const dishes = args.dishes
    .filter((d) => d.restaurantId === args.restaurant.id)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map<MenuDish>((d) => {
      const ev = evaluateDish(args.profile, args.exclusions, d);
      return {
        id: d.id, name: d.name, veg_type: d.vegType, jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel, allergens: [...d.allergens], price: d.price,
        prep_minutes: d.prepMinutes, rating: d.rating, eta_minutes: d.prepMinutes + travel,
        safe_for_you: ev.safe, unsafe_reasons: ev.reasons.map(describeReason),
      };
    });
  const r = args.restaurant;
  return {
    restaurant: {
      id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, rating: r.rating,
      is_open: r.isOpen, price_band: r.priceBand,
      distance_km: km === null ? null : Math.round(km * 10) / 10,
    },
    dishes,
    safe_dish_count: dishes.filter((d) => d.safe_for_you).length,
  };
}
