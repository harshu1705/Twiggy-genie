import { describe, it, expect } from "vitest";
import { cartHash } from "../../src/domain/cartHash";

const base = {
  restaurantId: "R001",
  address: "12 MG Road, Bengaluru",
  items: [
    { dishId: "D0001", quantity: 2, unitPrice: 150 },
    { dishId: "D0002", quantity: 1, unitPrice: 90 },
  ],
};

describe("cartHash [CART-05, ORD-01]", () => {
  it("is a 64-char hex sha256 and deterministic", () => {
    expect(cartHash(base)).toMatch(/^[0-9a-f]{64}$/);
    expect(cartHash(base)).toBe(cartHash(base));
  });
  it("does not depend on item order", () => {
    expect(cartHash({ ...base, items: [...base.items].reverse() })).toBe(cartHash(base));
  });
  it("changes when quantity, price, dish, restaurant or address changes", () => {
    const h = cartHash(base);
    const items = (i: number, patch: object) => base.items.map((x, n) => (n === i ? { ...x, ...patch } : x));
    expect(cartHash({ ...base, items: items(0, { quantity: 3 }) })).not.toBe(h);
    expect(cartHash({ ...base, items: items(0, { unitPrice: 151 }) })).not.toBe(h);
    expect(cartHash({ ...base, items: items(0, { dishId: "D0003" }) })).not.toBe(h);
    expect(cartHash({ ...base, restaurantId: "R002" })).not.toBe(h);
    expect(cartHash({ ...base, address: "221B Baker Street" })).not.toBe(h);
  });
  it("does not mutate its input", () => {
    const items = [...base.items].reverse();
    cartHash({ ...base, items });
    expect(items[0].dishId).toBe("D0002");
  });
});
