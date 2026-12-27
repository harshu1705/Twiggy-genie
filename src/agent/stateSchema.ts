// src/agent/stateSchema.ts
// The browser carries the agent state between turns, so the server treats it as untrusted input:
// anything malformed is replaced by a fresh state. (Even a forged state cannot place an order:
// the confirmation id is user-bound and re-validated by the server on every place_order.)

import { z } from "zod";
import { initialState, type AgentState } from "./state";

const stateSchema = z.object({
  turn: z.number().int().min(0).max(1000),
  constraints: z.object({
    exclusions: z.array(z.string().max(40)).max(20),
    maxTotal: z.number().int().min(1).max(100000).nullable(),
    maxEta: z.number().int().min(1).max(600).nullable(),
  }),
  pending: z.object({
    confirmationId: z.string().regex(/^cnf_[A-Za-z0-9_-]{10,40}$/),
    total: z.number().min(0).max(1_000_000),
    requiresExtra: z.boolean(),
    shownTurn: z.number().int().min(0).max(1000),
    text: z.string().max(4000),
  }).nullable(),
  highValueAskedTurn: z.number().int().min(0).max(1000).nullable(),
});

export function parseState(raw: unknown): AgentState {
  const r = stateSchema.safeParse(raw);
  return r.success ? (r.data as AgentState) : initialState();
}

export const chatRequestSchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) })).min(1).max(60),
  state: z.unknown().optional(),
}).refine((v) => {
  const last = v.messages[v.messages.length - 1]; // may be undefined when messages is empty
  return !!last && last.role === "user" && last.text.trim().length > 0;
}, { message: "The last message must be a non-empty user message" });
