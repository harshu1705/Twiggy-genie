// src/domain/cart.ts
// Quantity and total rules for a cart. No database here.

import { MAX_QUANTITY, ORDER_HARD_CAP } from "./config";
import { DomainError } from "./errors";

export interface PricedLine {
  quantity: number;
  unitPrice: number;
}

export function assertValidQuantity(q: unknown): asserts q is number {
  if (typeof q !== "number" || !Number.isInteger(q) || q < 1 || q > MAX_QUANTITY) {
    throw new DomainError("QUANTITY_INVALID", `Quantity must be a whole number from 1 to ${MAX_QUANTITY}.`, {
      hint: "Ask the user how many they want.",
      details: { received: q },
    });
  }
}

/** Adding the same dish again merges the quantity, still capped. */
export function mergeQuantity(existing: number, added: number): number {
  assertValidQuantity(added);
  const total = existing + added;
  assertValidQuantity(total);
  return total;
}

export function cartTotal(lines: readonly PricedLine[]): number {
  return lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
}

export function assertOrderWithinLimits(total: number): void {
  if (total > ORDER_HARD_CAP) {
    throw new DomainError(
      "ORDER_LIMIT_EXCEEDED",
      `Orders above ₹${ORDER_HARD_CAP} are not supported.`,
      { hint: "Ask the user to reduce the order.", details: { total, limit: ORDER_HARD_CAP } },
    );
  }
}

/** Over budget if the total exceeds the SMALLEST cap given (profile budget, stated "under ₹300", ...). */
export function isOverBudget(total: number, ...caps: Array<number | null | undefined>): boolean {
  const real = caps.filter((c): c is number => typeof c === "number");
  if (real.length === 0) return false;
  return total > Math.min(...real);
}
