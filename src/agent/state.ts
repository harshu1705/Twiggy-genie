// src/agent/state.ts
// The conversation state that decides whether an order may be placed. The model never sees or
// supplies the confirmation id: the gate below does, and only after a real user "yes".

import { mergeExclusions } from "@/domain/cartRules";
import { isAffirmative } from "./affirm";
import { extractExclusions, extractMaxEta, extractMaxTotal } from "./extract";

export interface PendingPreview {
  confirmationId: string;
  total: number;
  requiresExtra: boolean;
  shownTurn: number; // the user-turn number during which the preview was produced
  text: string; // the deterministic preview text shown to the user
}

export interface AgentState {
  turn: number; // number of user messages so far
  constraints: { exclusions: string[]; maxTotal: number | null; maxEta: number | null };
  pending: PendingPreview | null;
  highValueAskedTurn: number | null;
}

export const initialState = (): AgentState => ({
  turn: 0, constraints: { exclusions: [], maxTotal: null, maxEta: null }, pending: null, highValueAskedTurn: null,
});

/** Called once per user message: counts the turn and records any constraints the user stated (they only tighten). */
export function startTurn(state: AgentState, userMessage: string): AgentState {
  const total = extractMaxTotal(userMessage);
  const eta = extractMaxEta(userMessage);
  const min = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
  return {
    ...state,
    turn: state.turn + 1,
    constraints: {
      exclusions: mergeExclusions(state.constraints.exclusions, extractExclusions(userMessage)),
      maxTotal: min(state.constraints.maxTotal, total),
      maxEta: min(state.constraints.maxEta, eta),
    },
  };
}

export interface ToolOutcome { isError: boolean; data: unknown }

/** Updates the state after a tool ran. Any cart change cancels the pending preview. */
export function afterTool(state: AgentState, tool: string, outcome: ToolOutcome, previewText?: string): AgentState {
  if (outcome.isError) return state;
  const d = (outcome.data ?? {}) as Record<string, unknown>;
  switch (tool) {
    case "add_to_cart":
    case "place_order":
      return { ...state, pending: null, highValueAskedTurn: null };
    case "preview_order":
      if (typeof d.confirmation_id !== "string") return state;
      return {
        ...state,
        highValueAskedTurn: null,
        pending: {
          confirmationId: d.confirmation_id,
          total: Number(d.total ?? 0),
          requiresExtra: d.requires_extra_confirmation === true,
          shownTurn: state.turn,
          text: previewText ?? "",
        },
      };
    default:
      return state;
  }
}

export type GateDecision =
  | { allowed: true; confirmationId: string; highValueConfirmed: boolean }
  | { allowed: false; code: string; message: string; state: AgentState; askHighValue?: boolean };

/** The ONLY path to place_order. */
export function gatePlaceOrder(state: AgentState, latestUserMessage: string): GateDecision {
  const p = state.pending;
  if (!p) {
    return { allowed: false, code: "NO_PREVIEW", state, message: "There is no order preview yet. Call preview_order, show it to the user, and wait for their yes." };
  }
  if (p.shownTurn >= state.turn) {
    return { allowed: false, code: "PREVIEW_NOT_CONFIRMED_YET", state, message: "The preview was only just produced. Do not place the order now: the user has not seen it. Tell the user to reply yes if it looks right, then stop." };
  }
  if (!isAffirmative(latestUserMessage)) {
    return { allowed: false, code: "NOT_CONFIRMED", state, message: "The user's latest message is not a clear yes to the preview. Do not place the order. Answer what they said; if they changed something, update the cart and preview again." };
  }
  if (p.requiresExtra) {
    if (state.highValueAskedTurn === null || state.highValueAskedTurn >= state.turn) {
      return {
        allowed: false, code: "HIGH_VALUE_SECOND_CONFIRMATION", askHighValue: true,
        state: { ...state, highValueAskedTurn: state.turn },
        message: `The total is ₹${p.total}, above ₹2000. A second explicit confirmation is required. The app is asking the user now; do not place the order this turn.`,
      };
    }
    return { allowed: true, confirmationId: p.confirmationId, highValueConfirmed: true };
  }
  return { allowed: true, confirmationId: p.confirmationId, highValueConfirmed: false };
}
