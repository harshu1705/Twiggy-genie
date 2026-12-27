// src/mcp/tools.ts
// Connects each pure spec (toolSpecs.ts) to the service that does the work.

import type { z } from "zod";
import { parseOrThrow } from "@/domain/validation";
import type { UserRow } from "@/services/auth";
import { addToCart, viewCart } from "@/services/cart";
import { menuForUser, searchForUser } from "@/services/catalog";
import type { CommerceDeps } from "@/services/loaders";
import { cancelOrder, placeOrder, previewOrder, trackOrder } from "@/services/orders";
import type { ToolDef } from "./protocol";
import { toolSpecs } from "./toolSpecs";

export interface McpContext { user: UserRow; deps: CommerceDeps }

type Specs = typeof toolSpecs;
type ArgsOf<N extends Specs[number]["name"]> = z.output<Extract<Specs[number], { name: N }>["schema"]>;

const runners: { [N in Specs[number]["name"]]: (ctx: McpContext, a: ArgsOf<N>) => Promise<unknown> } = {
  search_restaurants: (c, a) =>
    searchForUser(c.deps, c.user, {
      city: a.city, cuisine: a.cuisine, vegOnly: a.veg_only, maxPrice: a.max_price, minRating: a.min_rating,
      maxEtaMinutes: a.max_eta_minutes, minSpice: a.min_spice, maxSpice: a.max_spice, query: a.query,
      openOnly: a.open_only, limit: a.limit, offset: a.offset,
    }, a.exclude_allergens),
  get_menu: (c, a) => menuForUser(c.deps, c.user, a.restaurant_id, a.exclude_allergens),
  add_to_cart: (c, a) =>
    addToCart(c.deps, c.user, {
      dishId: a.dish_id, quantity: a.quantity ?? 1, mode: a.mode ?? "add", replaceCart: a.replace_cart ?? false,
      excludeAllergens: a.exclude_allergens,
    }),
  view_cart: (c) => viewCart(c.deps, c.user),
  preview_order: (c, a) => previewOrder(c.deps, c.user, { maxTotal: a.max_total }),
  place_order: (c, a) => placeOrder(c.deps, c.user, { confirmationId: a.confirmation_id, highValueConfirmed: a.high_value_confirmed }),
  track_order: (c, a) => trackOrder(c.deps, c.user, a.order_id),
  cancel_order: (c, a) => cancelOrder(c.deps, c.user, a.order_id),
};

export const mcpTools: ToolDef<McpContext>[] = toolSpecs.map((s) => ({
  name: s.name, title: s.title, description: s.description,
  inputSchema: s.inputSchema, outputSchema: s.outputSchema, annotations: s.annotations,
  parse: (args: unknown) => parseOrThrow(s.schema, args),
  run: (ctx: McpContext, args: unknown) => (runners[s.name as keyof typeof runners] as (c: McpContext, a: unknown) => Promise<unknown>)(ctx, args),
}));

export { TOOL_NAMES } from "./toolSpecs";
