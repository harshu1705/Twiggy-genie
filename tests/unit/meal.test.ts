import { describe, expect, it } from "vitest";
import { istHour, mealForHour, mealNow } from "../../src/agent/meal";
import { buildSystemPrompt } from "../../src/agent/prompt";

describe("time-of-day suggestions [bonus]", () => {
  it("maps hours to meals", () => {
    const table: Array<[number, string]> = [[4, "late-night food"], [5, "breakfast"], [10, "breakfast"], [11, "lunch"], [14, "lunch"], [15, "evening snack"], [17, "evening snack"], [18, "dinner"], [22, "dinner"], [23, "late-night food"], [0, "late-night food"]];
    for (const [h, m] of table) expect(mealForHour(h)).toBe(m);
  });
  it("converts to India time", () => {
    expect(istHour(new Date("2026-12-25T07:00:00Z"))).toBe(12); // 12:30 IST
    expect(mealNow(new Date("2026-12-25T07:00:00Z"))).toBe("lunch");
    expect(mealNow(new Date("2026-12-25T15:00:00Z"))).toBe("dinner"); // 20:30 IST
    expect(mealNow(new Date("2026-12-25T19:30:00Z"))).toBe("late-night food"); // 01:00 IST
  });
  it("the system prompt tells the model which meal fits now and to reply in the user's language", () => {
    const p = buildSystemPrompt({ user: { diet: "veg", allergens: [], defaultBudget: 500, city: "Pune", address: null }, cartText: "empty", constraints: { exclusions: [], maxTotal: null, maxEta: null }, pendingPreview: false, now: new Date("2026-12-25T15:00:00Z") });
    expect(p).toMatch(/dinner time in India/);
    expect(p).toMatch(/Hinglish/);
  });
});
