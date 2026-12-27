// src/domain/cartRules.ts
// Decides what happens to a cart when the user adds, changes or removes a dish.
// Returns the NEW cart or throws a DomainError. No database.

import type { DishRecord, RestaurantFacts } from "./catalog";
import { assertOrderWithinLimits, assertValidQuantity, cartTotal, mergeQuantity } from "./cart";
import { DomainError, type ErrorCode } from "./errors";
import { describeReason } from "./menu";
import { normalizeAllergens } from "./allergens";
import { evaluateDish, type SafetyProfile, type SafetyReason } from "./safety";

export interface CartLine { dishId: string; quantity: number; unitPrice: number }
export interface CartState { restaurantId: string | null; lines: CartLine[] }
export type CartMode = "add" | "set";
export type CartAction = "added" | "updated" | "removed" | "replaced_cart" | "noop";

/** Allergen beats diet beats name/tag mismatch when choosing the error code. */
export function safetyError(dishName: string, dishId: string, reasons: readonly SafetyReason[]): DomainError {
  const code: ErrorCode = reasons.some((r) => r.kind === "ALLERGEN")
    ? "ALLERGEN_CONFLICT"
    : reasons.some((r) => r.kind === "DIET")
      ? "DIET_CONFLICT"
      : "NAME_TAG_MISMATCH";
  const why = reasons.map(describeReason).join("; ");
  return new DomainError(code, `"${dishName}" cannot be ordered: ${why}.`, {
    hint: "Do not add this dish. Tell the user why and suggest a safe alternative (use get_menu: dishes marked safe_for_you).",
    details: { dish_id: dishId, reasons: reasons.map(describeReason) },
  });
}

export function planCartChange(args: {
  cart: CartState; dish: DishRecord; restaurant: RestaurantFacts; quantity: number;
  mode: CartMode; replaceCart: boolean; profile: SafetyProfile; exclusions: readonly string[];
}): { cart: CartState; action: CartAction } {
  const { cart, dish, restaurant, mode } = args;
  const existing = cart.lines.find((l) => l.dishId === dish.id);

  // Removing never needs a safety check.
  if (mode === "set" && args.quantity === 0) {
    if (!existing) return { cart, action: "noop" };
    const lines = cart.lines.filter((l) => l.dishId !== dish.id);
    return { cart: { restaurantId: lines.length ? cart.restaurantId : null, lines }, action: "removed" };
  }

  assertValidQuantity(args.quantity);

  if (!restaurant.isOpen) {
    throw new DomainError("RESTAURANT_CLOSED", `${restaurant.name} is closed and cannot take orders right now.`, {
      hint: "Tell the user and offer open restaurants from search_restaurants.",
      details: { restaurant_id: restaurant.id },
    });
  }

  const ev = evaluateDish(args.profile, args.exclusions, dish);
  if (!ev.safe) throw safetyError(dish.name, dish.id, ev.reasons);

  let base = cart;
  let replaced = false;
  if (cart.restaurantId && cart.restaurantId !== restaurant.id && cart.lines.length > 0) {
    if (!args.replaceCart) {
      throw new DomainError("CART_RESTAURANT_MISMATCH", "Your cart has items from a different restaurant.", {
        hint: "A cart holds one restaurant. Ask the user whether to clear the cart; if yes, call add_to_cart again with replace_cart=true.",
        details: { current_restaurant_id: cart.restaurantId, requested_restaurant_id: restaurant.id },
      });
    }
    base = { restaurantId: restaurant.id, lines: [] };
    replaced = true;
  }

  const baseExisting = base.lines.find((l) => l.dishId === dish.id);
  const newQty = mode === "add" && baseExisting ? mergeQuantity(baseExisting.quantity, args.quantity) : args.quantity;
  const line: CartLine = { dishId: dish.id, quantity: newQty, unitPrice: dish.price };
  const lines = baseExisting ? base.lines.map((l) => (l.dishId === dish.id ? line : l)) : [...base.lines, line];

  assertOrderWithinLimits(cartTotal(lines));

  return {
    cart: { restaurantId: restaurant.id, lines },
    action: replaced ? "replaced_cart" : baseExisting ? "updated" : "added",
  };
}

/** Conversation-scoped constraints only ever GROW: merge, normalise, never drop. */
export function mergeExclusions(existing: readonly string[], incoming: readonly string[] | undefined): string[] {
  const n = normalizeAllergens([...existing, ...(incoming ?? [])]);
  return [...n.known, ...n.unknown];
}
