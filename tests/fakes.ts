// Scripted stand-ins for the model and the MCP server, so the agent loop can be tested end to end.
import type { LlmProvider, LlmRequest, LlmResponse, ToolCall, ToolSpecForLlm } from "../src/agent/llm";
import type { McpLike, McpOutcome } from "../src/agent/mcpClient";

export const say = (text: string): LlmResponse => ({ text, toolCalls: [], usage: { inputTokens: 10, outputTokens: 5 } });
export const call = (name: string, args: Record<string, unknown> = {}, id = `c_${name}`): ToolCall => ({ id, name, args });
export const calls = (...c: ToolCall[]): LlmResponse => ({ text: "", toolCalls: c, usage: { inputTokens: 10, outputTokens: 5 } });

/** Each completion pops the next scripted response (a value, or a function that can inspect the request). */
export function scriptedLlm(script: Array<LlmResponse | ((req: LlmRequest) => LlmResponse)>): LlmProvider & { requests: LlmRequest[] } {
  const queue = [...script];
  const requests: LlmRequest[] = [];
  return {
    name: "scripted", requests,
    async complete(req) {
      requests.push(req);
      const next = queue.shift();
      if (!next) throw new Error("scripted LLM ran out of responses");
      return typeof next === "function" ? next(req) : next;
    },
  };
}

const prop = (names: string[]) => Object.fromEntries(names.map((n) => [n, { type: "string" }]));
const SPECS: ToolSpecForLlm[] = [
  ["search_restaurants", ["query", "exclude_allergens", "max_eta_minutes", "max_price"]],
  ["get_menu", ["restaurant_id", "exclude_allergens"]],
  ["add_to_cart", ["dish_id", "quantity", "mode", "exclude_allergens", "replace_cart"]],
  ["view_cart", []], ["preview_order", ["max_total"]], ["place_order", ["confirmation_id", "high_value_confirmed"]],
  ["track_order", ["order_id"]], ["cancel_order", ["order_id"]],
].map(([name, props]) => ({ name: name as string, description: `${name}`, parameters: { type: "object", properties: prop(props as string[]) } }));

export interface FakeMcp extends McpLike { calls: Array<{ name: string; args: Record<string, unknown> }>; placed: Array<Record<string, unknown>> }

export function fakeMcp(opts: { unitPrice?: number; searchNote?: string; refuseDishes?: string[] } = {}): FakeMcp {
  const price = opts.unitPrice ?? 250;
  let cart: Array<{ dish_id: string; name: string; quantity: number }> = [];
  let lastConfirmation: string | null = null;
  let lastTotal = 0;
  let n = 0;
  const log: FakeMcp["calls"] = [];
  const placed: FakeMcp["placed"] = [];
  const viewCart = () => ({
    restaurant: cart.length ? { id: "R1", name: "Spice Garden" } : null,
    items: cart.map((i) => ({ ...i, unit_price: price, line_total: price * i.quantity, safe_for_you: true })),
    subtotal: cart.reduce((s, i) => s + price * i.quantity, 0), eta_minutes: 28, warnings: [], exclusions: [], max_total: null,
  });
  const err = (code: string, message: string): McpOutcome => ({ isError: true, data: { error: { code, message } } });
  return {
    calls: log, placed,
    async listTools() { return SPECS; },
    async callTool(name, args) {
      log.push({ name, args });
      switch (name) {
        case "search_restaurants":
          return { isError: false, data: { restaurants: [{ id: "R1", name: "Spice Garden", top_matches: [{ dish_id: "D1", name: "Veg Biryani", price }] }], total_matches: 1, ...(opts.searchNote ? { note: opts.searchNote } : {}) } };
        case "add_to_cart": {
          if (opts.refuseDishes?.includes(String(args.dish_id))) {
            return { isError: true, data: { error: { code: "ALLERGEN_CONFLICT", message: "\"Peanut Chaat\" cannot be ordered: contains peanut.", hint: "Do not add this dish. Tell the user why and suggest a safe alternative." } } };
          }
          const q = Number(args.quantity ?? 1);
          const existing = cart.find((i) => i.dish_id === args.dish_id);
          if (args.mode === "set") cart = q === 0 ? cart.filter((i) => i.dish_id !== args.dish_id) : existing ? cart.map((i) => (i === existing ? { ...i, quantity: q } : i)) : [...cart, { dish_id: String(args.dish_id), name: "Veg Biryani", quantity: q }];
          else if (existing) existing.quantity += q;
          else cart.push({ dish_id: String(args.dish_id), name: "Veg Biryani", quantity: q });
          return { isError: false, data: viewCart() };
        }
        case "view_cart": return { isError: false, data: viewCart() };
        case "preview_order": {
          if (cart.length === 0) return err("CART_EMPTY", "The cart is empty.");
          const v = viewCart();
          lastTotal = v.subtotal;
          lastConfirmation = `cnf_${++n}`;
          return { isError: false, data: {
            confirmation_id: lastConfirmation, expires_at: "2026-12-25T10:05:00.000Z", restaurant: { id: "R1", name: "Spice Garden" },
            items: v.items.map((i) => ({ dish_id: i.dish_id, name: i.name, quantity: i.quantity, unit_price: i.unit_price, line_total: i.line_total })),
            total: lastTotal, eta_minutes: 28, over_budget: false, budget_limit: 500, requires_extra_confirmation: lastTotal > 2000,
            address: "12 FC Road, Pune", warnings: [],
          } };
        }
        case "place_order": {
          if (args.confirmation_id !== lastConfirmation) return err("CONFIRMATION_INVALID", "That confirmation id is not valid.");
          if (lastTotal > 2000 && args.high_value_confirmed !== true) return err("HIGH_VALUE_CONFIRMATION_REQUIRED", "second confirmation needed");
          placed.push(args);
          const v = viewCart(); cart = []; lastConfirmation = null;
          return { isError: false, data: { order_id: "11111111-1111-4111-8111-111111111111", status: "PLACED", restaurant: { id: "R1", name: "Spice Garden" }, items: v.items, total: v.subtotal, address: "12 FC Road, Pune", eta_minutes: 28, eta_remaining_minutes: 28, placed_at: "2026-12-25T10:00:00.000Z", timeline: [] } };
        }
        default: return { isError: false, data: { status: "ok" } };
      }
    },
  };
}
