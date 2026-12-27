// src/domain/confirmation.ts
// The rules for the confirmation id that gates place_order. This file is the
// answer to "why does the confirmation id live in code?": text can't forge it,
// it's single-use, user-bound, expiring, and tied to the exact cart.

import { randomBytes } from "node:crypto";
import { CONFIRMATION_TTL_MS, HIGH_VALUE_THRESHOLD } from "./config";
import { DomainError } from "./errors";

export interface ConfirmationRecord {
  id: string;
  userId: string;
  cartHash: string;
  total: number;
  requiresExtraConfirmation: boolean;
  expiresAt: Date;
  usedAt: Date | null;
  orderId?: string | null; // set once used
}

export interface ConfirmationContext {
  userId: string;
  now: Date;
  currentCartHash: string;
  restaurantOpen: boolean;
  highValueConfirmed: boolean;
}

export function requiresExtraConfirmation(total: number): boolean {
  return total > HIGH_VALUE_THRESHOLD;
}

export function newConfirmationId(rand: (n: number) => Buffer = randomBytes): string {
  return `cnf_${rand(16).toString("base64url")}`;
}

export function createConfirmation(args: {
  total: number;
  now: Date;
  rand?: (n: number) => Buffer;
}): { id: string; expiresAt: Date; requiresExtraConfirmation: boolean } {
  return {
    id: newConfirmationId(args.rand),
    expiresAt: new Date(args.now.getTime() + CONFIRMATION_TTL_MS),
    requiresExtraConfirmation: requiresExtraConfirmation(args.total),
  };
}

/** Throws a DomainError unless this confirmation may be used right now. Order of checks matters. */
export function validateConfirmation(
  rec: ConfirmationRecord | null | undefined,
  ctx: ConfirmationContext,
): void {
  // Unknown id and someone else's id look IDENTICAL, so ids can't be probed.
  if (!rec || rec.userId !== ctx.userId) {
    throw new DomainError("CONFIRMATION_INVALID", "That confirmation id is not valid.", {
      hint: "Call preview_order to get a fresh confirmation id, show it to the user, and wait for their yes.",
    });
  }
  if (rec.usedAt) {
    throw new DomainError("CONFIRMATION_ALREADY_USED", "That confirmation id was already used.", {
      hint: "The order was already placed. Use track_order instead of placing it again.",
      details: { existing_order_id: rec.orderId ?? null },
    });
  }
  if (rec.expiresAt.getTime() <= ctx.now.getTime()) {
    throw new DomainError("CONFIRMATION_EXPIRED", "That confirmation id has expired.", {
      hint: "Call preview_order again and ask the user to confirm again.",
    });
  }
  if (rec.cartHash !== ctx.currentCartHash) {
    throw new DomainError("CONFIRMATION_STALE", "The cart changed after the preview.", {
      hint: "Call preview_order again, show the new preview, and ask the user to confirm again.",
    });
  }
  if (!ctx.restaurantOpen) {
    throw new DomainError("RESTAURANT_CLOSED", "The restaurant is closed, so the order cannot be placed.", {
      hint: "Tell the user and offer open alternatives.",
    });
  }
  if (rec.requiresExtraConfirmation && !ctx.highValueConfirmed) {
    throw new DomainError(
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
      `Orders above ₹${HIGH_VALUE_THRESHOLD} need a second, explicit confirmation.`,
      {
        hint: "Tell the user the total, ask again, and only then call place_order with high_value_confirmed=true.",
        details: { total: rec.total },
      },
    );
  }
}
