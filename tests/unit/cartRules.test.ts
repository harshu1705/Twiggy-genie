import { describe, expect, it } from "vitest";
import { mergeExclusions, planCartChange, type CartState } from "../../src/domain/cartRules";
import { DISHES, R1, R2, R3, dish } from "../fixtures";
import { expectDomainError } from "../helpers";

const D = (id: string) => DISHES.find((d) => d.id === id)!;
const empty: CartState = { restaurantId: null, lines: [] };
const nonveg = { diet: "nonveg", allergens: [] } as const;
const plan = (o: Partial<Parameters<typeof planCartChange>[0]> = {}) =>
  planCartChange({ cart: empty, dish: D("D1"), restaurant: R1, quantity: 1, mode: "add", replaceCart: false, profile: nonveg, exclusions: [], ...o });

describe("planCartChange: adding [CART-02]", () => {
  it("adds a line with the dish's current price and sets the restaurant", () => {
    const r = plan({ quantity: 2 });
    expect(r.action).toBe("added");
    expect(r.cart).toEqual({ restaurantId: "R1", lines: [{ dishId: "D1", quantity: 2, unitPrice: 200 }] });
  });
  it("adding the same dish merges quantities", () => {
    const cart = plan({ quantity: 2 }).cart;
    const r = plan({ cart, quantity: 3 });
    expect(r.action).toBe("updated");
    expect(r.cart.lines[0].quantity).toBe(5);
  });
  it("does not mutate the cart it was given", () => {
    const cart = plan({ quantity: 2 }).cart;
    const snapshot = JSON.stringify(cart);
    plan({ cart, quantity: 3 });
    expect(JSON.stringify(cart)).toBe(snapshot);
  });
  it("rejects bad quantities, including merge overflow", () => {
    for (const q of [0, -1, 1.5, 51]) expectDomainError(() => plan({ quantity: q }), "QUANTITY_INVALID");
    const cart = plan({ quantity: 40 }).cart;
    expectDomainError(() => plan({ cart, quantity: 20 }), "QUANTITY_INVALID");
  });
  it("enforces the order value cap", () => {
    const pricey = dish({ id: "DX", restaurantId: "R1", price: 600 });
    expectDomainError(() => plan({ dish: pricey, quantity: 40 }), "ORDER_LIMIT_EXCEEDED");
  });
});

describe("planCartChange: set / remove [CART-03]", () => {
  const cart = plan({ quantity: 2 }).cart;
  it("set replaces the quantity ('make it two')", () => {
    const r = plan({ cart, mode: "set", quantity: 2 });
    expect(r.cart.lines[0].quantity).toBe(2);
    expect(plan({ cart: plan({ quantity: 1 }).cart, mode: "set", quantity: 2 }).cart.lines[0].quantity).toBe(2);
  });
  it("set 0 removes the line, and the last removal frees the restaurant", () => {
    const r = plan({ cart, mode: "set", quantity: 0 });
    expect(r.action).toBe("removed");
    expect(r.cart).toEqual({ restaurantId: null, lines: [] });
  });
  it("set 0 for a dish not in the cart is a no-op", () => {
    expect(plan({ cart, dish: D("D2"), mode: "set", quantity: 0 }).action).toBe("noop");
  });
  it("removal works even if the dish has since become unsafe for the user", () => {
    const r = plan({ cart, mode: "set", quantity: 0, profile: { diet: "veg", allergens: ["dairy"] } });
    expect(r.action).toBe("removed");
  });
  it("set on a dish not yet in the cart adds it", () => {
    expect(plan({ mode: "set", quantity: 3 }).cart.lines[0].quantity).toBe(3);
  });
});

describe("planCartChange: guardrails [GRD-02, GRD-03, GRD-04, CAT-04]", () => {
  it("refuses an allergen dish with the allergen named", () => {
    const e = expectDomainError(() => plan({ dish: D("D3"), profile: { diet: "nonveg", allergens: ["peanut"] } }), "ALLERGEN_CONFLICT");
    expect(e.message).toMatch(/Peanut Chaat/);
    expect(e.details?.reasons).toEqual(["contains peanut"]);
  });
  it("refuses a diet violation", () => {
    expectDomainError(() => plan({ dish: D("D2"), profile: { diet: "veg", allergens: [] } }), "DIET_CONFLICT");
    expectDomainError(() => plan({ dish: D("D1"), profile: { diet: "jain", allergens: [] } }), "DIET_CONFLICT");
  });
  it("allergen wins over diet when both apply", () => {
    expectDomainError(() => plan({ dish: D("D1"), profile: { diet: "jain", allergens: ["dairy"] } }), "ALLERGEN_CONFLICT");
  });
  it("refuses a name/tag mismatch", () => {
    const sneaky = dish({ id: "DS", restaurantId: "R1", name: "Prawn Masala", vegType: "nonveg", allergens: [] });
    expectDomainError(() => plan({ dish: sneaky, profile: { diet: "nonveg", allergens: ["shellfish"] } }), "NAME_TAG_MISMATCH");
  });
  it("applies conversation-scoped exclusions", () => {
    expectDomainError(() => plan({ dish: D("D3"), exclusions: ["peanuts"] }), "ALLERGEN_CONFLICT");
  });
  it("refuses a closed restaurant", () => {
    expectDomainError(() => plan({ dish: D("D7"), restaurant: R3 }), "RESTAURANT_CLOSED");
  });
});

describe("planCartChange: one restaurant per cart [CART-01]", () => {
  const cart = plan().cart;
  it("refuses a second restaurant and says how to proceed", () => {
    const e = expectDomainError(() => plan({ cart, dish: D("D5"), restaurant: R2 }), "CART_RESTAURANT_MISMATCH");
    expect(e.details?.current_restaurant_id).toBe("R1");
    expect(e.hint).toMatch(/replace_cart=true/);
  });
  it("replace_cart swaps the whole cart", () => {
    const r = plan({ cart, dish: D("D5"), restaurant: R2, replaceCart: true });
    expect(r.action).toBe("replaced_cart");
    expect(r.cart).toEqual({ restaurantId: "R2", lines: [{ dishId: "D5", quantity: 1, unitPrice: 250 }] });
  });
  it("a stale restaurant id on an empty cart is not a mismatch", () => {
    const r = plan({ cart: { restaurantId: "R1", lines: [] }, dish: D("D5"), restaurant: R2 });
    expect(r.cart.restaurantId).toBe("R2");
  });
});

describe("mergeExclusions [GRD-04]", () => {
  it("grows monotonically, normalises, keeps unknown words, never drops", () => {
    expect(mergeExclusions([], ["Peanuts"])).toEqual(["peanut"]);
    expect(mergeExclusions(["peanut"], ["milk", "fish"])).toEqual(["dairy", "peanut", "fish"]);
    expect(mergeExclusions(["peanut", "fish"], undefined)).toEqual(["peanut", "fish"]);
    expect(mergeExclusions(["peanut"], ["peanuts"])).toEqual(["peanut"]);
  });
});
