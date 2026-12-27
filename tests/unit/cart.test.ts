import { describe, it, expect } from "vitest";
import {
  assertOrderWithinLimits, assertValidQuantity, cartTotal, isOverBudget, mergeQuantity,
} from "../../src/domain/cart";
import { expectDomainError } from "../helpers";

describe("assertValidQuantity [CART-02]", () => {
  it("accepts whole numbers 1..50", () => {
    expect(() => assertValidQuantity(1)).not.toThrow();
    expect(() => assertValidQuantity(50)).not.toThrow();
  });
  it("rejects 0, negatives, fractions, 51, NaN and strings", () => {
    for (const bad of [0, -1, 1.5, 51, Number.NaN, "2", null, undefined]) {
      expectDomainError(() => assertValidQuantity(bad), "QUANTITY_INVALID");
    }
  });
});

describe("mergeQuantity", () => {
  it("adds quantities", () => expect(mergeQuantity(2, 3)).toBe(5));
  it("refuses to exceed the cap", () => {
    expectDomainError(() => mergeQuantity(30, 30), "QUANTITY_INVALID");
  });
});

describe("cartTotal", () => {
  it("sums quantity * unit price", () => {
    expect(cartTotal([{ quantity: 2, unitPrice: 100 }, { quantity: 1, unitPrice: 50 }])).toBe(250);
  });
  it("is 0 for an empty cart", () => expect(cartTotal([])).toBe(0));
});

describe("assertOrderWithinLimits", () => {
  it("allows exactly the hard cap, rejects above it", () => {
    expect(() => assertOrderWithinLimits(20000)).not.toThrow();
    expectDomainError(() => assertOrderWithinLimits(20001), "ORDER_LIMIT_EXCEEDED");
  });
});

describe("isOverBudget [GRD-05]", () => {
  it("is over only when strictly above the cap", () => {
    expect(isOverBudget(300, 300)).toBe(false);
    expect(isOverBudget(301, 300)).toBe(true);
  });
  it("uses the smallest cap given and ignores missing ones", () => {
    expect(isOverBudget(350, 500, 300)).toBe(true);
    expect(isOverBudget(350, 500, null, undefined)).toBe(false);
  });
  it("is never over with no caps", () => expect(isOverBudget(99999)).toBe(false));
});
