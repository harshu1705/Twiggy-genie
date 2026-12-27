import { describe, expect, it } from "vitest";
import { splitPreview } from "../../src/components/splitPreview";
import { formatPreview, formatOrder, highValueAsk } from "../../src/agent/format";

const preview = {
  confirmation_id: "cnf_x", expires_at: "", restaurant: { id: "R1", name: "Spice Garden" },
  items: [{ dish_id: "D1", name: "Veg Biryani", quantity: 2, unit_price: 200, line_total: 400 }],
  total: 400, eta_minutes: 28, over_budget: false, budget_limit: 500, requires_extra_confirmation: false, address: "12 FC Road", warnings: [],
};

describe("splitPreview (the UI swaps the markdown preview for a receipt card)", () => {
  it("leaves text without a preview untouched", () => {
    expect(splitPreview("Just chatting")).toEqual({ before: "Just chatting", after: "", hadPreview: false });
  });
  it("separates the model's words from the app-written preview block", () => {
    const text = `Found a good one.\n\n${formatPreview(preview)}`;
    const r = splitPreview(text);
    expect(r.hadPreview).toBe(true);
    expect(r.before).toBe("Found a good one.");
    expect(r.after).toBe("");
  });
  it("keeps what follows the block (the second-confirmation ask, the order-placed note)", () => {
    const text = `Ok.\n\n${formatPreview(preview)}\n\n${highValueAsk(2500)}\n\n${formatOrder({
      order_id: "o1", status: "PLACED", restaurant: { id: "R1", name: "Spice Garden" }, items: [], total: 400, address: "A",
      eta_minutes: 28, eta_remaining_minutes: 28, placed_at: "", timeline: [],
    })}`;
    const r = splitPreview(text);
    expect(r.before).toBe("Ok.");
    expect(r.after).toMatch(/^⚠ This order is ₹2500/);
    expect(r.after).toMatch(/Order placed/);
    expect(r.after).not.toMatch(/Order preview/);
  });
  it("works when the model said nothing before the preview", () => {
    expect(splitPreview(formatPreview(preview)).before).toBe("");
  });
});
