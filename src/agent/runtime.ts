// src/agent/runtime.ts
// One user turn of the Genie agent: the model proposes tool calls, CODE decides what is allowed.
//   - stated constraints (allergens, budget, delivery time) are injected into every tool call
//   - place_order is reachable only through the confirmation gate (state.ts)
//   - the order preview and the "order placed" message are written by the app, not the model

import { mergeExclusions } from "@/domain/cartRules";
import type { OrderResult, PreviewResult } from "@/services/orders";
import { isAffirmative } from "./affirm";
import { formatOrder, formatPreview, highValueAsk } from "./format";
import { LlmError, type ChatMessage, type LlmProvider, type ToolCall, type ToolResultMsg, type ToolSpecForLlm } from "./llm";
import type { McpLike, McpOutcome } from "./mcpClient";
import { buildSystemPrompt, type PromptUser } from "./prompt";
import { afterTool, gatePlaceOrder, startTurn, type AgentState } from "./state";

export type AgentEvent =
  | { type: "text"; delta: string }
  | { type: "tool_call"; id: string; name: string; args: Record<string, unknown> }
  | { type: "tool_result"; id: string; name: string; ok: boolean; summary: string }
  | { type: "cart" }
  | { type: "preview"; preview: PreviewResult; notes: string[] }
  | { type: "order"; order: OrderResult }
  | { type: "state"; state: AgentState }
  | { type: "done"; usage: { inputTokens: number; outputTokens: number } }
  | { type: "error"; message: string };

export interface HistoryMessage { role: "user" | "assistant"; text: string }
export interface TurnResult {
  assistantText: string; state: AgentState; usage: { inputTokens: number; outputTokens: number };
  toolCalls: number; steps: number;
}

const MAX_TOOL_CONTENT = 12_000;
const PLACE_ORDER_FOR_MODEL: Pick<ToolSpecForLlm, "description" | "parameters"> = {
  description: "Place the order the user has just confirmed. Takes NO arguments: the app supplies the confirmation id. It is refused unless the user said yes to a preview in an earlier message.",
  parameters: { type: "object", properties: {} },
};

const toList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);
const minNum = (a: unknown, b: number): number => (typeof a === "number" && Number.isFinite(a) ? Math.min(a, b) : b);

function summarize(name: string, o: McpOutcome): string {
  if (o.isError) {
    const e = (o.data as { error?: { code?: string; message?: string } })?.error;
    return `${e?.code ?? "ERROR"}: ${e?.message ?? "failed"}`;
  }
  const d = (o.data ?? {}) as Record<string, unknown>;
  switch (name) {
    case "search_restaurants": return `${d.total_matches ?? 0} restaurant(s) found`;
    case "get_menu": return `${d.safe_dish_count ?? 0} safe dish(es) on the menu`;
    case "add_to_cart":
    case "view_cart": return `cart: ${(d.items as unknown[] | undefined)?.length ?? 0} item(s), subtotal ₹${d.subtotal ?? 0}`;
    case "preview_order": return `preview ready: total ₹${d.total ?? "?"}`;
    case "place_order": return `order placed (${d.status ?? ""})`;
    default: return `ok (${d.status ?? "done"})`;
  }
}

function cartText(o: McpOutcome): string {
  if (o.isError) return "unknown";
  const d = o.data as { restaurant: { name: string } | null; items: Array<{ name: string; quantity: number; dish_id: string }>; subtotal: number };
  if (!d.restaurant || d.items.length === 0) return "empty";
  return `${d.restaurant.name}: ${d.items.map((i) => `${i.quantity} × ${i.name} [${i.dish_id}]`).join(", ")} (₹${d.subtotal})`;
}

function clarifyIfEmptyCart(message: string): string | null {
  if (/\b(?:something|anything) (?:nice|good|tasty)\b/i.test(message)) return "What kind of food are you in the mood for?";
  if (/\bmake it (?:two|2)\b/i.test(message)) return "What would you like me to make two of?";
  return null;
}

export async function runTurn(args: {
  llm: LlmProvider; mcp: McpLike; history: HistoryMessage[]; state: AgentState; user: PromptUser;
  emit: (e: AgentEvent) => void; maxSteps?: number;
}): Promise<TurnResult> {
  const { llm, mcp, emit } = args;
  const latest = args.history[args.history.length - 1];
  if (!latest || latest.role !== "user") throw new Error("The last history message must be from the user");

  let state = startTurn(args.state, latest.text);
  const usage = { inputTokens: 0, outputTokens: 0 };
  let toolCallCount = 0;
  let steps = 0;
  let previewShown = false;
  let previewAttempted = false;
  let cartChanged = false;
  let placeOrderAttempted = false;
  let highValueAsked = false;
  let placed: OrderResult | null = null;
  let modelUnavailable = false;

  const initialCartText = cartText(await mcp.callTool("view_cart", {}));
  const clarification = initialCartText === "empty" ? clarifyIfEmptyCart(latest.text) : null;
  if (clarification) {
    emit({ type: "text", delta: clarification });
    emit({ type: "state", state });
    emit({ type: "done", usage });
    return { assistantText: clarification, state, usage, toolCalls: 0, steps: 0 };
  }

  const specs = await mcp.listTools();
  const specByName = new Map(specs.map((s) => [s.name, s]));
  const modelTools: ToolSpecForLlm[] = specs.map((s) => (s.name === "place_order" ? { name: s.name, ...PLACE_ORDER_FOR_MODEL } : s));

  const system = buildSystemPrompt({
    user: args.user, cartText: initialCartText,
    constraints: state.constraints, pendingPreview: state.pending !== null,
  });
  const messages: ChatMessage[] = args.history.map((m) => (m.role === "user" ? { role: "user", text: m.text } : { role: "assistant", text: m.text }));

  async function execute(call: ToolCall): Promise<{ outcome: McpOutcome; forModel: string }> {
    if (call.name === "preview_order") previewAttempted = true;
    if (call.name === "place_order") placeOrderAttempted = true;
    const spec = specByName.get(call.name);
    if (!spec) return { outcome: { isError: true, data: { error: { code: "UNKNOWN_TOOL", message: `There is no tool named ${call.name}.` } } }, forModel: "" };

    let callArgs: Record<string, unknown> = { ...call.args };
    const props = (spec.parameters.properties ?? {}) as Record<string, unknown>;
    // Constraints the user stated are applied by code, whatever the model passes.
    if ("exclude_allergens" in props && state.constraints.exclusions.length) {
      callArgs.exclude_allergens = mergeExclusions(toList(callArgs.exclude_allergens), state.constraints.exclusions);
    }
    if (call.name === "search_restaurants") {
      if (state.constraints.maxTotal !== null) callArgs.max_price = minNum(callArgs.max_price, state.constraints.maxTotal);
      if (state.constraints.maxEta !== null) callArgs.max_eta_minutes = minNum(callArgs.max_eta_minutes, state.constraints.maxEta);
    }
    if (call.name === "preview_order" && state.constraints.maxTotal !== null) callArgs.max_total = minNum(callArgs.max_total, state.constraints.maxTotal);

    let outcome: McpOutcome;
    if (call.name === "place_order") {
      callArgs = {}; // the model supplies nothing
      const g = gatePlaceOrder(state, latest.text);
      if (!g.allowed) {
        state = g.state;
        if (g.askHighValue) highValueAsked = true;
        outcome = { isError: true, data: { error: { code: g.code, message: g.message } } };
      } else {
        callArgs = { confirmation_id: g.confirmationId, high_value_confirmed: g.highValueConfirmed };
        outcome = await mcp.callTool("place_order", callArgs);
        if (!outcome.isError) placed = outcome.data as OrderResult;
      }
    } else {
      outcome = await mcp.callTool(call.name, callArgs);
    }
    emit({ type: "tool_call", id: call.id, name: call.name, args: callArgs });

    let forModel = JSON.stringify(outcome.data ?? null);
    if (call.name === "preview_order" && !outcome.isError) {
      const p = outcome.data as PreviewResult;
      const notes: string[] = [];
      if (state.constraints.maxTotal !== null && p.total > state.constraints.maxTotal) notes.push(`Total ₹${p.total} is above the ₹${state.constraints.maxTotal} limit you gave.`);
      if (state.constraints.maxEta !== null && p.eta_minutes > state.constraints.maxEta) notes.push(`Estimated ${p.eta_minutes} min is longer than the ${state.constraints.maxEta} min you wanted.`);
      state = afterTool(state, "preview_order", outcome, formatPreview(p, notes));
      previewShown = true;
      emit({ type: "preview", preview: p, notes });
      forModel = JSON.stringify({ ...p, genie_notes: notes.length ? notes : undefined, genie_instruction: "The app is now showing this preview to the user. Do not repeat it. Stop and wait for their reply." });
    } else {
      state = afterTool(state, call.name, outcome);
      if (call.name === "add_to_cart") previewShown = false;
    }
    if (!outcome.isError && call.name === "add_to_cart") cartChanged = true;
    if (!outcome.isError && ["add_to_cart", "place_order", "cancel_order"].includes(call.name)) emit({ type: "cart" });
    if (placed && call.name === "place_order" && !outcome.isError) emit({ type: "order", order: placed });
    return { outcome, forModel: forModel.length > MAX_TOOL_CONTENT ? forModel.slice(0, MAX_TOOL_CONTENT) + '..."truncated"' : forModel };
  }

  let modelText = "";
  try {
    const limit = args.maxSteps ?? 8;
    while (steps < limit) {
      steps++;
      const res = await llm.complete({ system, messages, tools: modelTools });
      usage.inputTokens += res.usage.inputTokens;
      usage.outputTokens += res.usage.outputTokens;
      if (res.toolCalls.length === 0) { modelText = res.text; break; }

      messages.push({ role: "assistant", text: res.text, toolCalls: res.toolCalls });
      const results: ToolResultMsg[] = [];
      for (const call of res.toolCalls) {
        toolCallCount++;
        const { outcome, forModel } = await execute(call);
        emit({ type: "tool_result", id: call.id, name: call.name, ok: !outcome.isError, summary: summarize(call.name, outcome) });
        results.push({ id: call.id, name: call.name, content: forModel || JSON.stringify(outcome.data) });
      }
      messages.push({ role: "tool", results });
    }
    if (!modelText && steps >= limit) modelText = "I got a bit tangled up on that one. Could you say it again in a simpler way?";
  } catch (e) {
    modelUnavailable = true;
    const detail = e instanceof LlmError ? e.message : e instanceof Error ? e.message : String(e);
    emit({ type: "error", message: `The assistant model is unavailable (${detail.slice(0, 120)}).` });
    modelText = "I'm having trouble reaching my language model right now. Nothing was changed on your order. Please try again in a moment.";
  }

  if (cartChanged && !previewAttempted && !placed && !modelUnavailable) {
    const call: ToolCall = { id: `app_preview_${steps}`, name: "preview_order", args: {} };
    toolCallCount++;
    const { outcome } = await execute(call);
    emit({ type: "tool_result", id: call.id, name: call.name, ok: !outcome.isError, summary: summarize(call.name, outcome) });
    if (!outcome.isError) modelText = "I've prepared a preview for you to review.";
  }

  if (!placeOrderAttempted && state.pending && isAffirmative(latest.text)) {
    const call: ToolCall = { id: `app_place_${steps}`, name: "place_order", args: {} };
    toolCallCount++;
    const { outcome } = await execute(call);
    emit({ type: "tool_result", id: call.id, name: call.name, ok: !outcome.isError, summary: summarize(call.name, outcome) });
    if (placed) modelText = "Thanks for confirming. I've placed your order.";
    else if (highValueAsked) modelText = "";
  }

  const parts = [modelText.trim()];
  if (previewShown && state.pending) parts.push(state.pending.text);
  if (highValueAsked && state.pending) parts.push(highValueAsk(state.pending.total));
  if (placed) parts.push(formatOrder(placed));
  const assistantText = parts.filter(Boolean).join("\n\n");

  const words = assistantText.split(/(\s+)/);
  for (let i = 0; i < words.length; i += 6) emit({ type: "text", delta: words.slice(i, i + 6).join("") });
  emit({ type: "state", state });
  emit({ type: "done", usage });
  return { assistantText, state, usage, toolCalls: toolCallCount, steps };
}
