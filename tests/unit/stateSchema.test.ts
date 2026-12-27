import { describe, expect, it } from "vitest";
import { chatRequestSchema, parseState } from "../../src/agent/stateSchema";
import { initialState } from "../../src/agent/state";

describe("parseState: the browser's state is untrusted", () => {
  const good = { turn: 2, constraints: { exclusions: ["peanut"], maxTotal: 300, maxEta: 30 },
    pending: { confirmationId: "cnf_abcdefghijklmnopqrstuv", total: 250, requiresExtra: false, shownTurn: 1, text: "preview" }, highValueAskedTurn: null };
  it("accepts a valid state unchanged", () => expect(parseState(good)).toEqual(good));
  it("replaces garbage with a fresh state", () => {
    for (const bad of [null, undefined, "x", 42, {}, { ...good, turn: -1 }, { ...good, pending: { ...good.pending, confirmationId: "not-an-id" } },
      { ...good, constraints: { ...good.constraints, maxTotal: 0 } }, { ...good, turn: 99999 }]) {
      expect(parseState(bad)).toEqual(initialState());
    }
  });
});

describe("chatRequestSchema", () => {
  it("needs a final non-empty user message", () => {
    expect(chatRequestSchema.safeParse({ messages: [{ role: "user", text: "hi" }] }).success).toBe(true);
    expect(chatRequestSchema.safeParse({ messages: [{ role: "assistant", text: "hi" }] }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ messages: [{ role: "user", text: "   " }] }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ messages: [] }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ messages: [{ role: "user", text: "x".repeat(4001) }] }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ messages: [{ role: "system", text: "hi" }] }).success).toBe(false);
  });
});
