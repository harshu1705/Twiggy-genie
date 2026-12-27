// src/services/cart.ts
// add_to_cart and view_cart. Every change runs in one transaction with the cart row locked,
// so two parallel requests can't corrupt it.

import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { cartItems, carts, dishes } from "@/db/schema";
import { cartEtaMinutes, haversineKm } from "@/domain/eta";
import { ASSUMED_KM_WITHOUT_LOCATION, type DishRecord } from "@/domain/catalog";
import { mergeExclusions, planCartChange, type CartLine, type CartMode } from "@/domain/cartRules";
import { DomainError } from "@/domain/errors";
import { describeReason } from "@/domain/menu";
import { evaluateDish } from "@/domain/safety";
import type { UserRow } from "./auth";
import { loadDishMap, loadRestaurant, locationFor, toDishRecord, toRestaurantFacts, type CommerceDeps } from "./loaders";
import { restaurants } from "@/db/schema";

export interface CartView {
  restaurant: { id: string; name: string } | null;
  items: Array<{ dish_id: string; name: string; quantity: number; unit_price: number; line_total: number; safe_for_you: boolean }>;
  subtotal: number;
  eta_minutes: number | null;
  warnings: string[];
  exclusions: string[];
  max_total: number | null;
}

/** Creates the user's cart row if needed, then locks it for the rest of the transaction. */
export async function lockedCart(tx: Db, userId: string) {
  await tx.insert(carts).values({ userId }).onConflictDoNothing({ target: carts.userId });
  const rows = await tx.select().from(carts).where(eq(carts.userId, userId)).for("update");
  const cart = rows[0];
  const items = await tx.select().from(cartItems).where(eq(cartItems.cartId, cart.id));
  return { cart, items };
}

export const toLines = (items: ReadonlyArray<{ dishId: string; quantity: number; unitPrice: number }>): CartLine[] =>
  items.map((i) => ({ dishId: i.dishId, quantity: i.quantity, unitPrice: i.unitPrice }));

export async function addToCart(
  deps: CommerceDeps,
  user: UserRow,
  args: { dishId: string; quantity: number; mode: CartMode; replaceCart: boolean; excludeAllergens?: readonly string[] },
): Promise<CartView> {
  let failure: unknown = null;

  await deps.db.transaction(async (tx) => {
    const { cart, items } = await lockedCart(tx, user.id);

    // Constraints the user states are saved even if this particular add is refused.
    const exclusions = mergeExclusions(cart.excludeAllergens, args.excludeAllergens);
    if (exclusions.length !== cart.excludeAllergens.length) {
      await tx.update(carts).set({ excludeAllergens: exclusions }).where(eq(carts.id, cart.id));
    }

    try {
      const dishRows = await tx.select().from(dishes).where(eq(dishes.id, args.dishId)).limit(1);
      if (!dishRows[0]) {
        throw new DomainError("DISH_NOT_FOUND", `No dish with id ${args.dishId}.`, { hint: "Use get_menu to find valid dish ids." });
      }
      const dish = toDishRecord(dishRows[0]);
      const restRows = await tx.select().from(restaurants).where(eq(restaurants.id, dish.restaurantId)).limit(1);
      const restaurant = toRestaurantFacts(restRows[0]);

      const plan = planCartChange({
        cart: { restaurantId: cart.restaurantId, lines: toLines(items) },
        dish, restaurant, quantity: args.quantity, mode: args.mode, replaceCart: args.replaceCart,
        profile: { diet: user.diet, allergens: user.allergens }, exclusions,
      });

      if (plan.action !== "noop") {
        await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
        if (plan.cart.lines.length > 0) {
          await tx.insert(cartItems).values(plan.cart.lines.map((l) => ({ cartId: cart.id, dishId: l.dishId, quantity: l.quantity, unitPrice: l.unitPrice })));
        }
        await tx.update(carts).set({ restaurantId: plan.cart.restaurantId, updatedAt: new Date() }).where(eq(carts.id, cart.id));
      }
    } catch (e) {
      failure = e; // commit the saved constraints, then re-throw below
    }
  });

  if (failure) throw failure;
  return viewCart(deps, user);
}

export async function viewCart(deps: CommerceDeps, user: UserRow): Promise<CartView> {
  const { cart, items } = await deps.db.transaction((tx) => lockedCart(tx, user.id));
  if (!cart.restaurantId || items.length === 0) {
    return { restaurant: null, items: [], subtotal: 0, eta_minutes: null, warnings: [], exclusions: cart.excludeAllergens, max_total: cart.maxTotal };
  }
  const dishMap: Map<string, DishRecord> = await loadDishMap(deps.db, items.map((i) => i.dishId));
  const restaurant = await loadRestaurant(deps.db, cart.restaurantId);
  const loc = await locationFor(deps.db, user, restaurant?.city);
  const warnings: string[] = [];
  if (restaurant && !restaurant.isOpen) warnings.push(`${restaurant.name} is closed right now; this cart cannot be ordered.`);

  const profile = { diet: user.diet, allergens: user.allergens };
  const view = items.map((i) => {
    const d = dishMap.get(i.dishId);
    const price = d?.price ?? i.unitPrice;
    const ev = d ? evaluateDish(profile, cart.excludeAllergens, d) : { safe: false, reasons: [] };
    if (!ev.safe && d) warnings.push(`"${d.name}" is no longer suitable for you (${ev.reasons.map(describeReason).join("; ")}). Remove it.`);
    return { dish_id: i.dishId, name: d?.name ?? i.dishId, quantity: i.quantity, unit_price: price, line_total: price * i.quantity, safe_for_you: ev.safe };
  });

  const km = loc && restaurant ? haversineKm(loc, restaurant) : ASSUMED_KM_WITHOUT_LOCATION;
  const preps = items.map((i) => dishMap.get(i.dishId)?.prepMinutes).filter((p): p is number => typeof p === "number");
  return {
    restaurant: restaurant ? { id: restaurant.id, name: restaurant.name } : null,
    items: view,
    subtotal: view.reduce((s, l) => s + l.line_total, 0),
    eta_minutes: preps.length ? cartEtaMinutes(preps, km) : null,
    warnings,
    exclusions: cart.excludeAllergens,
    max_total: cart.maxTotal,
  };
}
