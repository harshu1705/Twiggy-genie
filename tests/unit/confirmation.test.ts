import { describe, it, expect } from "vitest";
import {
  createConfirmation, newConfirmationId, requiresExtraConfirmation, validateConfirmation,
  type ConfirmationContext, type ConfirmationRecord,
} from "../../src/domain/confirmation";
import { CONFIRMATION_TTL_MS } from "../../src/domain/config";
import { expectDomainError } from "../helpers";

const now = new Date("2026-12-23T10:00:00Z");
const rec = (o: Partial<ConfirmationRecord> = {}): ConfirmationRecord => ({
  id: "cnf_x", userId: "u1", cartHash: "h1", total: 500, requiresExtraConfirmation: false,
  expiresAt: new Date(now.getTime() + CONFIRMATION_TTL_MS), usedAt: null, ...o,
});
const ctx = (o: Partial<ConfirmationContext> = {}): ConfirmationContext => ({
  userId: "u1", now, currentCartHash: "h1", restaurantOpen: true, highValueConfirmed: false, ...o,
});

describe("validateConfirmation [ORD-01, MCP-04]", () => {
  it("accepts a fresh, matching confirmation", () => {
    expect(() => validateConfirmation(rec(), ctx())).not.toThrow();
  });

  it("rejects missing and foreign ids with IDENTICAL errors (no probing)", () => {
    const missing = expectDomainError(() => validateConfirmation(null, ctx()), "CONFIRMATION_INVALID");
    expectDomainError(() => validateConfirmation(undefined, ctx()), "CONFIRMATION_INVALID");
    const foreign = expectDomainError(() => validateConfirmation(rec({ userId: "u2" }), ctx()), "CONFIRMATION_INVALID");
    expect(foreign.message).toBe(missing.message);
  });

  it("rejects a used id and reports the existing order", () => {
    const e = expectDomainError(
      () => validateConfirmation(rec({ usedAt: now, orderId: "o1" }), ctx()),
      "CONFIRMATION_ALREADY_USED",
    );
    expect(e.details?.existing_order_id).toBe("o1");
  });

  it("expires exactly at the TTL (boundary)", () => {
    const expiresAt = new Date(now.getTime() + 1000);
    expect(() => validateConfirmation(rec({ expiresAt }), ctx({ now: new Date(now.getTime() + 999) }))).not.toThrow();
    expectDomainError(
      () => validateConfirmation(rec({ expiresAt }), ctx({ now: new Date(now.getTime() + 1000) })),
      "CONFIRMATION_EXPIRED",
    );
  });

  it("a used AND expired id reports ALREADY_USED", () => {
    expectDomainError(
      () => validateConfirmation(rec({ usedAt: now, expiresAt: new Date(0) }), ctx()),
      "CONFIRMATION_ALREADY_USED",
    );
  });

  it("rejects when the cart changed since the preview", () => {
    expectDomainError(() => validateConfirmation(rec(), ctx({ currentCartHash: "h2" })), "CONFIRMATION_STALE");
  });

  it("rejects when the restaurant has closed", () => {
    expectDomainError(() => validateConfirmation(rec(), ctx({ restaurantOpen: false })), "RESTAURANT_CLOSED");
  });

  it("high-value orders need the second confirmation [ORD-02]", () => {
    const big = rec({ total: 2500, requiresExtraConfirmation: true });
    expectDomainError(() => validateConfirmation(big, ctx()), "HIGH_VALUE_CONFIRMATION_REQUIRED");
    expect(() => validateConfirmation(big, ctx({ highValueConfirmed: true }))).not.toThrow();
  });

  it("stale beats high-value (precedence)", () => {
    const big = rec({ total: 2500, requiresExtraConfirmation: true });
    expectDomainError(() => validateConfirmation(big, ctx({ currentCartHash: "h2" })), "CONFIRMATION_STALE");
  });
});

describe("requiresExtraConfirmation [GRD-08]", () => {
  it("is strictly above 2000", () => {
    expect(requiresExtraConfirmation(2000)).toBe(false);
    expect(requiresExtraConfirmation(2001)).toBe(true);
  });
});

describe("ids and creation", () => {
  it("ids are cnf_ + 22 url-safe chars and unique", () => {
    const a = newConfirmationId();
    expect(a).toMatch(/^cnf_[A-Za-z0-9_-]{22}$/);
    expect(newConfirmationId()).not.toBe(a);
  });
  it("createConfirmation sets a 5-minute expiry and the high-value flag", () => {
    const c = createConfirmation({ total: 2001, now });
    expect(c.expiresAt.getTime() - now.getTime()).toBe(5 * 60 * 1000);
    expect(c.requiresExtraConfirmation).toBe(true);
    expect(createConfirmation({ total: 100, now }).requiresExtraConfirmation).toBe(false);
  });
});
