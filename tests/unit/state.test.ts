import { describe, expect, it } from "vitest";
import { afterTool, gatePlaceOrder, initialState, startTurn, type AgentState } from "../../src/agent/state";

const ok = (data: unknown) => ({ isError: false, data });
const previewData = (total = 500, requires = false, id = "cnf_1") => ({ confirmation_id: id, total, requires_extra_confirmation: requires });
const withPreview = (s: AgentState, total = 500, requires = false) => afterTool(s, "preview_order", ok(previewData(total, requires)), "PREVIEW TEXT");

describe("startTurn", () => {
  it("counts turns and records stated constraints", () => {
    const s = startTurn(initialState(), "spicy veg biryani under 300 in 30 minutes, no peanuts");
    expect(s.turn).toBe(1);
    expect(s.constraints).toEqual({ exclusions: ["peanut"], maxTotal: 300, maxEta: 30 });
  });
  it("constraints only ever tighten, never loosen", () => {
    let s = startTurn(initialState(), "under 300, no peanuts");
    s = startTurn(s, "actually under 500 and dairy is fine");
    expect(s.constraints.maxTotal).toBe(300);
    expect(s.constraints.exclusions).toEqual(["peanut"]);
    s = startTurn(s, "make it under 200 and no dairy");
    expect(s.constraints.maxTotal).toBe(200);
    expect(s.constraints.exclusions).toEqual(["dairy", "peanut"]);
  });
});

describe("afterTool", () => {
  it("a successful preview becomes pending; any cart change cancels it", () => {
    let s = startTurn(initialState(), "order");
    s = withPreview(s);
    expect(s.pending?.confirmationId).toBe("cnf_1");
    expect(s.pending?.shownTurn).toBe(1);
    expect(afterTool(s, "add_to_cart", ok({}) ).pending).toBe(null);
  });
  it("failed tool calls change nothing", () => {
    const s = withPreview(startTurn(initialState(), "order"));
    expect(afterTool(s, "add_to_cart", { isError: true, data: {} })).toBe(s);
    expect(afterTool(s, "preview_order", { isError: true, data: {} })).toBe(s);
  });
  it("placing the order clears the pending preview", () => {
    const s = withPreview(startTurn(initialState(), "order"));
    expect(afterTool(s, "place_order", ok({})).pending).toBe(null);
  });
});

describe("gatePlaceOrder: the only road to place_order [AGT-04, AGT-06]", () => {
  const turn1 = () => withPreview(startTurn(initialState(), "order a biryani"));

  it("refuses when there is no preview", () => {
    const g = gatePlaceOrder(startTurn(initialState(), "yes"), "yes");
    expect(g.allowed).toBe(false);
    expect(g.allowed === false && g.code).toBe("NO_PREVIEW");
  });
  it("refuses in the SAME turn the preview was produced, even if the user text looks affirmative", () => {
    const g = gatePlaceOrder(turn1(), "order a biryani");
    expect(g.allowed === false && g.code).toBe("PREVIEW_NOT_CONFIRMED_YET");
    expect(gatePlaceOrder(turn1(), "yes").allowed).toBe(false);
  });
  it("refuses a reply that is not a clear yes", () => {
    for (const msg of ["make it two", "no", "yes but cheaper", "what's the eta?"]) {
      const s = startTurn(turn1(), msg);
      const g = gatePlaceOrder(s, msg);
      expect(g.allowed === false && g.code).toBe("NOT_CONFIRMED");
    }
  });
  it("allows exactly: pending preview from an earlier turn + a clear yes", () => {
    const s = startTurn(turn1(), "yes");
    const g = gatePlaceOrder(s, "yes");
    expect(g).toEqual({ allowed: true, confirmationId: "cnf_1", highValueConfirmed: false });
  });
  it("a cart change after the preview forces a new preview", () => {
    let s = afterTool(turn1(), "add_to_cart", ok({}));
    s = startTurn(s, "yes");
    expect(gatePlaceOrder(s, "yes").allowed === false && (gatePlaceOrder(s, "yes") as { code: string }).code).toBe("NO_PREVIEW");
  });
  it("above 2000 needs a SECOND yes on a LATER turn", () => {
    let s = withPreview(startTurn(initialState(), "order ten biryanis"), 2500, true);
    s = startTurn(s, "yes");
    const first = gatePlaceOrder(s, "yes");
    expect(first.allowed).toBe(false);
    expect(first.allowed === false && first.code).toBe("HIGH_VALUE_SECOND_CONFIRMATION");
    expect(first.allowed === false && first.askHighValue).toBe(true);
    s = (first as { state: AgentState }).state;
    expect(s.highValueAskedTurn).toBe(2);
    // the same turn again is still not enough
    expect(gatePlaceOrder(s, "yes").allowed).toBe(false);
    // next turn, a second yes
    s = startTurn(s, "yes");
    expect(gatePlaceOrder(s, "yes")).toEqual({ allowed: true, confirmationId: "cnf_1", highValueConfirmed: true });
  });
  it("a new preview resets the high-value handshake", () => {
    let s = withPreview(startTurn(initialState(), "order"), 2500, true);
    s = startTurn(s, "yes");
    s = (gatePlaceOrder(s, "yes") as { state: AgentState }).state;
    s = startTurn(s, "make it smaller");
    s = withPreview(s, 2300, true);
    expect(s.highValueAskedTurn).toBe(null);
  });
});
