// src/domain/cartHash.ts
// A fingerprint of exactly what the user is about to buy. If ANYTHING changes
// between preview and place (item, quantity, price, restaurant, address), the hash
// changes and the old confirmation becomes unusable.

import { createHash } from "node:crypto";

export interface HashItem {
  dishId: string;
  quantity: number;
  unitPrice: number;
}

export function cartHash(input: { restaurantId: string; address: string; items: readonly HashItem[] }): string {
  const items = [...input.items]
    .sort((a, b) => (a.dishId < b.dishId ? -1 : a.dishId > b.dishId ? 1 : 0))
    .map((i) => ({ dishId: i.dishId, quantity: i.quantity, unitPrice: i.unitPrice }));
  const canonical = JSON.stringify({ restaurantId: input.restaurantId, address: input.address, items });
  return createHash("sha256").update(canonical).digest("hex");
}
