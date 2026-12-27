// src/domain/preview.ts
// Builds the order preview from a cart, re-checking EVERYTHING against the current profile (CART-06, GRD-10).

import { assertOrderWithinLimits, cartTotal, isOverBudget } from "./cart";
import type { CartLine } from "./cartRules";
import { safetyError } from "./cartRules";
import { cartHash } from "./cartHash";
import type { DishRecord, RestaurantFacts } from "./catalog";
import { requiresExtraConfirmation } from "./confirmation";
import type { Diet } from "./diet";
import { DomainError } from "./errors";
import { ASSUMED_KM_WITHOUT_LOCATION } from "./catalog";
import { cartEtaMinutes, haversineKm, travelMinutes, type LatLng } from "./eta";
import { defaultAddress } from "./location";
import { evaluateDish } from "./safety";

export interface PreviewLine { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }
export interface Preview {
  restaurant: { id: string; name: string };
  lines: PreviewLine[]; total: number; etaMinutes: number; prepMinutes: number; travelMinutes: number;
  overBudget: boolean; budgetLimit: number | null; requiresExtraConfirmation: boolean;
  address: string; cartHash: string; warnings: string[];
}

export interface PreviewUser {
  diet: Diet; allergens: readonly string[]; defaultBudget: number; city: string | null; address: string | null;
}

/** The hash only depends on what is being bought and where, so it can be computed without safety checks. */
export function cartHashFor(args: {
  restaurantId: string; lines: readonly CartLine[]; dishes: ReadonlyMap<string, DishRecord>; address: string;
}): string {
  return cartHash({
    restaurantId: args.restaurantId,
    address: args.address,
    items: args.lines.map((l) => ({
      dishId: l.dishId, quantity: l.quantity, unitPrice: args.dishes.get(l.dishId)?.price ?? l.unitPrice,
    })),
  });
}

export function resolveAddress(user: PreviewUser): string {
  return user.address ?? defaultAddress(user.city);
}

export function buildPreview(args: {
  cart: { restaurantId: string | null; lines: readonly CartLine[]; maxTotal: number | null; excludeAllergens: readonly string[] };
  dishes: ReadonlyMap<string, DishRecord>;
  restaurant: RestaurantFacts | null;
  user: PreviewUser;
  userLoc: LatLng | null;
  maxTotalParam?: number | null;
}): Preview {
  const { cart, user } = args;
  if (!cart.restaurantId || cart.lines.length === 0) {
    throw new DomainError("CART_EMPTY", "The cart is empty.", { hint: "Add dishes with add_to_cart first." });
  }
  if (!args.restaurant || args.restaurant.id !== cart.restaurantId) {
    throw new DomainError("NOT_FOUND", "The cart's restaurant no longer exists.", { hint: "Clear the cart and start again." });
  }
  const restaurant = args.restaurant;
  if (!restaurant.isOpen) {
    throw new DomainError("RESTAURANT_CLOSED", `${restaurant.name} is closed and cannot take orders right now.`, {
      hint: "Tell the user and offer open restaurants from search_restaurants.",
    });
  }

  const profile = { diet: user.diet, allergens: user.allergens };
  const lines: PreviewLine[] = [];
  for (const l of cart.lines) {
    const dish = args.dishes.get(l.dishId);
    if (!dish || dish.restaurantId !== restaurant.id) {
      throw new DomainError("DISH_NOT_FOUND", `Dish ${l.dishId} is no longer available.`, { hint: "Remove it with add_to_cart mode=set quantity=0." });
    }
    const ev = evaluateDish(profile, cart.excludeAllergens, dish);
    if (!ev.safe) throw safetyError(dish.name, dish.id, ev.reasons);
    lines.push({ dish_id: dish.id, name: dish.name, quantity: l.quantity, unit_price: dish.price, line_total: dish.price * l.quantity });
  }

  const total = cartTotal(lines.map((l) => ({ quantity: l.quantity, unitPrice: l.unit_price })));
  assertOrderWithinLimits(total);

  const warnings: string[] = [];
  const km = args.userLoc ? haversineKm(args.userLoc, restaurant) : ASSUMED_KM_WITHOUT_LOCATION;
  if (!args.userLoc) warnings.push("Delivery distance is approximate because the location is unknown.");
  const prepList = lines.map((l) => args.dishes.get(l.dish_id)!.prepMinutes);
  const etaMinutes = cartEtaMinutes(prepList, km);

  const caps = [user.defaultBudget, cart.maxTotal, args.maxTotalParam];
  const real = caps.filter((c): c is number => typeof c === "number");
  const overBudget = isOverBudget(total, ...caps);
  if (overBudget) warnings.push(`Total ₹${total} is above the budget limit of ₹${Math.min(...real)}. Tell the user and offer cheaper options.`);
  const extra = requiresExtraConfirmation(total);
  if (extra) warnings.push(`Total ₹${total} is above ₹2000: ask the user to confirm a second time before placing.`);

  const address = resolveAddress(user);
  return {
    restaurant: { id: restaurant.id, name: restaurant.name },
    lines, total, etaMinutes, prepMinutes: Math.max(...prepList), travelMinutes: travelMinutes(km),
    overBudget, budgetLimit: real.length ? Math.min(...real) : null,
    requiresExtraConfirmation: extra, address,
    cartHash: cartHashFor({ restaurantId: restaurant.id, lines: cart.lines, dishes: args.dishes, address }),
    warnings,
  };
}
