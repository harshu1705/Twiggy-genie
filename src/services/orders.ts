// src/services/orders.ts
// preview_order, place_order, track_order, cancel_order. The rules live in src/domain
// (tested without a database); this file only loads rows, calls them, and saves results.

import { and, desc, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { cartItems, carts, orderConfirmations, orderEvents, orderItems, orders } from "@/db/schema";
import {
  createConfirmation, validateConfirmation, type ConfirmationRecord,
} from "@/domain/confirmation";
import { DomainError } from "@/domain/errors";
import {
  canCancel, etaRemainingMinutes, statusAt, transitionsReached, type LifecycleParams, type OrderStatus,
} from "@/domain/lifecycle";
import { buildPreview, cartHashFor, resolveAddress } from "@/domain/preview";
import type { UserRow } from "./auth";
import { lockedCart, toLines } from "./cart";
import { clockOf, loadDishMap, loadRestaurant, locationFor, toPreviewUser, type CommerceDeps } from "./loaders";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const stageSecondsOf = (d: CommerceDeps) => d.stageSeconds ?? 20;

export interface PreviewResult {
  confirmation_id: string;
  expires_at: string;
  restaurant: { id: string; name: string };
  items: Array<{ dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }>;
  total: number;
  eta_minutes: number;
  over_budget: boolean;
  budget_limit: number | null;
  requires_extra_confirmation: boolean;
  address: string;
  warnings: string[];
}

export interface OrderResult {
  order_id: string;
  status: OrderStatus;
  restaurant: { id: string; name: string };
  items: Array<{ dish_id: string; name: string; quantity: number; unit_price: number }>;
  total: number;
  address: string;
  eta_minutes: number;
  eta_remaining_minutes: number;
  placed_at: string;
  timeline: Array<{ status: string; at: string }>;
}

// ---------------------------------------------------------------- preview
export async function previewOrder(
  deps: CommerceDeps,
  user: UserRow,
  args: { maxTotal?: number | null } = {},
): Promise<PreviewResult> {
  const now = clockOf(deps);
  return deps.db.transaction(async (tx) => {
    const { cart, items } = await lockedCart(tx, user.id);
    const dishMap = await loadDishMap(tx, items.map((i) => i.dishId));
    const restaurant = cart.restaurantId ? await loadRestaurant(tx, cart.restaurantId) : null;
    const preview = buildPreview({
      cart: { restaurantId: cart.restaurantId, lines: toLines(items), maxTotal: cart.maxTotal, excludeAllergens: cart.excludeAllergens },
      dishes: dishMap, restaurant, user: toPreviewUser(user),
      userLoc: await locationFor(tx, user, restaurant?.city), maxTotalParam: args.maxTotal ?? null,
    });

    // A stated budget ("under 300") sticks to the cart from now on.
    if (args.maxTotal != null) {
      const merged = cart.maxTotal == null ? args.maxTotal : Math.min(cart.maxTotal, args.maxTotal);
      await tx.update(carts).set({ maxTotal: merged }).where(eq(carts.id, cart.id));
    }

    // Only the newest preview is usable.
    await tx.delete(orderConfirmations).where(and(eq(orderConfirmations.userId, user.id), isNull(orderConfirmations.usedAt)));
    const conf = createConfirmation({ total: preview.total, now });
    await tx.insert(orderConfirmations).values({
      id: conf.id, userId: user.id, cartId: cart.id, cartHash: preview.cartHash, total: preview.total,
      requiresExtraConfirmation: conf.requiresExtraConfirmation, overBudget: preview.overBudget,
      snapshot: preview as unknown as Record<string, unknown>, expiresAt: conf.expiresAt,
    });

    return {
      confirmation_id: conf.id, expires_at: conf.expiresAt.toISOString(), restaurant: preview.restaurant,
      items: preview.lines, total: preview.total, eta_minutes: preview.etaMinutes,
      over_budget: preview.overBudget, budget_limit: preview.budgetLimit,
      requires_extra_confirmation: preview.requiresExtraConfirmation, address: preview.address, warnings: preview.warnings,
    };
  });
}

// ---------------------------------------------------------------- lifecycle helpers
function paramsFor(o: typeof orders.$inferSelect, now: Date, stageSeconds: number): LifecycleParams {
  return {
    placedAt: o.placedAt, now, cancelledAt: o.cancelledAt, prepMinutes: o.prepMinutes,
    travelMinutes: o.travelMinutes, stageSeconds,
  };
}

/** Brings the stored status/events up to date with the clock, then describes the order. */
async function syncAndDescribe(db: Db, o: typeof orders.$inferSelect, now: Date, stageSeconds: number): Promise<OrderResult> {
  const p = paramsFor(o, now, stageSeconds);
  const status = statusAt(p);
  const reached: Array<{ status: OrderStatus; at: Date }> = transitionsReached(p);
  if (o.cancelledAt && o.cancelledAt.getTime() <= now.getTime()) reached.push({ status: "CANCELLED", at: o.cancelledAt });
  if (reached.length) {
    await db.insert(orderEvents).values(reached.map((t) => ({ orderId: o.id, status: t.status, at: t.at }))).onConflictDoNothing();
  }
  if (status !== o.status) await db.update(orders).set({ status }).where(eq(orders.id, o.id));

  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id));
  const events = await db.select().from(orderEvents).where(eq(orderEvents.orderId, o.id)).orderBy(orderEvents.at);
  const restaurant = await loadRestaurant(db, o.restaurantId);
  return {
    order_id: o.id, status, restaurant: { id: o.restaurantId, name: restaurant?.name ?? o.restaurantId },
    items: items.map((i) => ({ dish_id: i.dishId, name: i.name, quantity: i.quantity, unit_price: i.unitPrice })),
    total: o.total, address: o.address, eta_minutes: o.etaMinutes,
    eta_remaining_minutes: etaRemainingMinutes({ ...p, etaMinutes: o.etaMinutes }),
    placed_at: o.placedAt.toISOString(),
    timeline: events.map((e) => ({ status: e.status, at: e.at.toISOString() })),
  };
}

async function findOwnOrder(db: Db, userId: string, orderId: string, lock = false) {
  if (!UUID.test(orderId)) throw new DomainError("NOT_FOUND", "Order not found.", { hint: "Check the order_id returned by place_order." });
  const q = db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, userId))).limit(1);
  const rows = await (lock ? q.for("update") : q);
  if (!rows[0]) throw new DomainError("NOT_FOUND", "Order not found.", { hint: "Check the order_id returned by place_order." });
  return rows[0];
}

// ---------------------------------------------------------------- place
export async function placeOrder(
  deps: CommerceDeps,
  user: UserRow,
  args: { confirmationId: string; highValueConfirmed?: boolean },
): Promise<OrderResult> {
  const now = clockOf(deps);
  const orderId = await deps.db.transaction(async (tx) => {
    // 1) Lock the confirmation row: parallel place_order calls queue up here and the second sees "used".
    const confRows = await tx
      .select().from(orderConfirmations)
      .where(and(eq(orderConfirmations.id, args.confirmationId), eq(orderConfirmations.userId, user.id)))
      .for("update");
    const conf = confRows[0];
    let record: ConfirmationRecord | null = null;
    if (conf) {
      let existing: string | null = null;
      if (conf.usedAt) {
        const o = await tx.select({ id: orders.id }).from(orders).where(eq(orders.confirmationId, conf.id)).limit(1);
        existing = o[0]?.id ?? null;
      }
      record = {
        id: conf.id, userId: conf.userId, cartHash: conf.cartHash, total: conf.total,
        requiresExtraConfirmation: conf.requiresExtraConfirmation, expiresAt: conf.expiresAt, usedAt: conf.usedAt, orderId: existing,
      };
    }

    // 2) Current cart + the hash of what would be bought right now.
    const { cart, items } = await lockedCart(tx, user.id);
    const dishMap = await loadDishMap(tx, items.map((i) => i.dishId));
    const restaurant = cart.restaurantId ? await loadRestaurant(tx, cart.restaurantId) : null;
    const previewUser = toPreviewUser(user);
    const currentHash = cart.restaurantId && items.length
      ? cartHashFor({ restaurantId: cart.restaurantId, lines: toLines(items), dishes: dishMap, address: resolveAddress(previewUser) })
      : "";

    // 3) The gate: missing / foreign / used / expired / stale / closed / high-value.
    validateConfirmation(record, {
      userId: user.id, now, currentCartHash: currentHash,
      restaurantOpen: restaurant?.isOpen ?? false, highValueConfirmed: args.highValueConfirmed === true,
    });

    // 4) Re-run every guardrail on the cart as it is NOW (GRD-10).
    const preview = buildPreview({
      cart: { restaurantId: cart.restaurantId, lines: toLines(items), maxTotal: cart.maxTotal, excludeAllergens: cart.excludeAllergens },
      dishes: dishMap, restaurant, user: previewUser, userLoc: await locationFor(tx, user, restaurant?.city),
    });

    // 5) Write the order, consume the confirmation, empty the cart. All or nothing.
    const created = await tx.insert(orders).values({
      userId: user.id, restaurantId: preview.restaurant.id, confirmationId: record!.id, total: preview.total,
      address: preview.address, etaMinutes: preview.etaMinutes, prepMinutes: preview.prepMinutes,
      travelMinutes: preview.travelMinutes, highValueConfirmed: preview.requiresExtraConfirmation && args.highValueConfirmed === true,
      placedAt: now,
    }).returning();
    const order = created[0];
    await tx.insert(orderItems).values(preview.lines.map((l) => ({
      orderId: order.id, dishId: l.dish_id, name: l.name, quantity: l.quantity, unitPrice: l.unit_price,
    })));
    await tx.insert(orderEvents).values({ orderId: order.id, status: "PLACED", at: now }).onConflictDoNothing();
    await tx.update(orderConfirmations).set({ usedAt: now }).where(eq(orderConfirmations.id, record!.id));
    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx.update(carts).set({ restaurantId: null, maxTotal: null, updatedAt: now }).where(eq(carts.id, cart.id));
    return order.id;
  });

  return trackOrder(deps, user, orderId);
}

// ---------------------------------------------------------------- track / cancel / list
export async function trackOrder(deps: CommerceDeps, user: UserRow, orderId: string): Promise<OrderResult> {
  const order = await findOwnOrder(deps.db, user.id, orderId);
  return syncAndDescribe(deps.db, order, clockOf(deps), stageSecondsOf(deps));
}

export async function cancelOrder(deps: CommerceDeps, user: UserRow, orderId: string): Promise<OrderResult> {
  const now = clockOf(deps);
  const stageSeconds = stageSecondsOf(deps);
  await deps.db.transaction(async (tx) => {
    const order = await findOwnOrder(tx, user.id, orderId, true);
    const status = statusAt(paramsFor(order, now, stageSeconds));
    if (status === "CANCELLED") return; // cancelling twice is harmless
    if (!canCancel(status)) {
      throw new DomainError("CANCEL_NOT_ALLOWED", `The order is already ${status} and can no longer be cancelled.`, {
        hint: "Orders can only be cancelled while PLACED or ACCEPTED. Tell the user.",
        details: { status },
      });
    }
    // Record the stages reached before the cancellation, then the cancellation itself.
    const reached = transitionsReached(paramsFor(order, now, stageSeconds));
    if (reached.length) await tx.insert(orderEvents).values(reached.map((t) => ({ orderId: order.id, status: t.status, at: t.at }))).onConflictDoNothing();
    await tx.update(orders).set({ cancelledAt: now, status: "CANCELLED" }).where(eq(orders.id, order.id));
    await tx.insert(orderEvents).values({ orderId: order.id, status: "CANCELLED", at: now }).onConflictDoNothing();
  });
  return trackOrder(deps, user, orderId);
}

export async function listOrders(deps: CommerceDeps, user: UserRow): Promise<OrderResult[]> {
  const rows = await deps.db.select().from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.placedAt)).limit(20);
  const now = clockOf(deps);
  const out: OrderResult[] = [];
  for (const o of rows) out.push(await syncAndDescribe(deps.db, o, now, stageSecondsOf(deps)));
  return out;
}
