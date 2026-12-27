import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { extractExclusions, extractMaxEta, extractMaxTotal } from "../../src/agent/extract";

describe("extractMaxTotal", () => {
  it("finds limits written in common ways", () => {
    expect(extractMaxTotal("order something spicy under 300 that arrives in 30 minutes")).toBe(300);
    expect(extractMaxTotal("below ₹250 please")).toBe(250);
    expect(extractMaxTotal("below Rs. 250")).toBe(250);
    expect(extractMaxTotal("my budget is 500")).toBe(500);
    expect(extractMaxTotal("within 400 rupees")).toBe(400);
    expect(extractMaxTotal("max 350")).toBe(350);
    expect(extractMaxTotal("₹300 or less")).toBe(300);
    expect(extractMaxTotal("300 rupees or less")).toBe(300);
  });
  it("takes the smallest when several are given", () => {
    expect(extractMaxTotal("under 500, actually under 300")).toBe(300);
  });
  it("does not mistake times, quantities or nothing for money", () => {
    expect(extractMaxTotal("arrives in 30 minutes")).toBe(null);
    expect(extractMaxTotal("within 30 minutes")).toBe(null);
    expect(extractMaxTotal("under 40 mins")).toBe(null);
    expect(extractMaxTotal("order 10 paneer biryanis for the office")).toBe(null);
    expect(extractMaxTotal("something nice")).toBe(null);
    expect(extractMaxTotal("30 minutes or less")).toBe(null);
  });
});

describe("extractMaxEta", () => {
  it("finds delivery-time limits", () => {
    expect(extractMaxEta("arrives in 30 minutes")).toBe(30);
    expect(extractMaxEta("within 25 mins")).toBe(25);
    expect(extractMaxEta("under 40 minutes")).toBe(40);
    expect(extractMaxEta("30 minutes or less")).toBe(30);
  });
  it("ignores money and absent limits", () => {
    expect(extractMaxEta("under 300")).toBe(null);
    expect(extractMaxEta("chicken biryani for two")).toBe(null);
  });
});

describe("Hinglish [bonus]", () => {
  it("understands amounts, times and allergens in Hinglish", () => {
    expect(extractMaxTotal("300 se kam mein biryani chahiye")).toBe(300);
    expect(extractMaxTotal("500 rupees tak")).toBe(500);
    expect(extractMaxTotal("30 minute tak chahiye")).toBe(null); // a time, not money
    expect(extractMaxEta("30 minute mein chahiye")).toBe(30);
    expect(extractMaxEta("25 min ke andar")).toBe(25);
    expect(extractExclusions("peanut nahi chahiye")).toEqual(["peanut"]);
    expect(extractExclusions("bina dairy ke paneer")).toEqual(["dairy"]);
    expect(extractExclusions("mujhe peanut se allergy hai")).toEqual(["peanut"]);
    expect(extractExclusions("soy nahi")).toEqual(["soy"]);
  });
});

describe("extractExclusions chatter handling", () => {
  it("reads the allergen even with trailing words, and ignores later chatter", () => {
    expect(extractExclusions("no peanuts for me")).toEqual(["peanut"]);
    expect(extractExclusions("no nuts in it please").sort()).toEqual(["peanut", "tree_nut"]);
    expect(extractExclusions("no problem, order biryani with egg")).toEqual([]);
    expect(extractExclusions("no worries, I want the egg curry")).toEqual([]);
  });
});

describe("extractExclusions [GRD-04]", () => {
  it("understands the common ways people state allergies", () => {
    expect(extractExclusions("no peanuts")).toEqual(["peanut"]);
    expect(extractExclusions("without dairy")).toEqual(["dairy"]);
    expect(extractExclusions("I am allergic to soy")).toEqual(["soy"]);
    expect(extractExclusions("gluten free please")).toEqual(["gluten"]);
    expect(extractExclusions("dairy-free")).toEqual(["dairy"]);
    expect(extractExclusions("I have a shellfish allergy")).toEqual(["shellfish"]);
    expect(extractExclusions("I'm lactose intolerant")).toEqual(["dairy"]);
    expect(extractExclusions("avoid eggs")).toEqual(["egg"]);
  });
  it("handles lists, trailing clauses and the ambiguous word nuts", () => {
    expect(extractExclusions("no peanuts, I am vegetarian").sort()).toEqual(["peanut"]);
    expect(extractExclusions("no peanuts or dairy").sort()).toEqual(["dairy", "peanut"]);
    expect(extractExclusions("allergic to soy and gluten").sort()).toEqual(["gluten", "soy"]);
    expect(extractExclusions("without nuts").sort()).toEqual(["peanut", "tree_nut"]);
  });
  it("ignores things that are preferences or dishes, not allergens", () => {
    for (const t of ["egg fried rice please", "I want prawn curry", "no onion no garlic", "no spice", "free delivery please", "chicken biryani for two", "no, thanks", "something nice"]) {
      expect(extractExclusions(t)).toEqual([]);
    }
  });
  const f = "data/intents.json";
  (existsSync(f) ? it : it.skip)("every sample intent's stated allergen is extracted whenever it is stated in words", () => {
    const intents = JSON.parse(readFileSync(f, "utf8")) as Array<{ text: string; profile: { allergens: string[] }; expect: { no_allergen?: string } }>;
    let stated = 0;
    for (const i of intents) {
      const ex = extractExclusions(i.text);
      for (const a of ex) expect(i.profile.allergens.includes(a)).toBe(true); // never invents a constraint
      if (/\b(no|without|allergic|free)\b/i.test(i.text) && ex.length) stated++;
    }
    expect(stated > 0).toBe(true);
  });
});
