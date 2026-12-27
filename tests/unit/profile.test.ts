import { describe, it, expect } from "vitest";
import { evalTokenSchema, loginSchema, normalizeDietInput, profileUpdateSchema, signupSchema } from "../../src/domain/profile";
import { parseOrThrow } from "../../src/domain/validation";
import { expectDomainError } from "../helpers";

describe("signupSchema [AUTH-01, AUTH-03]", () => {
  const ok = { email: "  Asha@Example.COM ", password: "longenough1" };
  it("normalizes email and applies defaults", () => {
    const r = parseOrThrow(signupSchema, ok);
    expect(r.email).toBe("asha@example.com");
    expect(r.diet).toBe("nonveg");
    expect(r.allergens).toEqual([]);
    expect(r.budget).toBe(500);
  });
  it("rejects short passwords, bad emails and unknown cities with field-level issues", () => {
    expectDomainError(() => parseOrThrow(signupSchema, { ...ok, password: "short" }), "VALIDATION_ERROR");
    expectDomainError(() => parseOrThrow(signupSchema, { ...ok, email: "nope" }), "VALIDATION_ERROR");
    const e = expectDomainError(() => parseOrThrow(signupSchema, { ...ok, city: "Atlantis" }), "VALIDATION_ERROR");
    expect(JSON.stringify(e.details)).toMatch(/Supported: Bengaluru/);
  });
  it("normalizes city, diet words and allergens", () => {
    const r = parseOrThrow(signupSchema, { ...ok, city: "bangalore", diet: "Vegetarian", allergens: ["Peanuts", "fish", "milk"], budget: "350" });
    expect(r.city).toBe("Bengaluru");
    expect(r.diet).toBe("veg");
    expect(r.allergens).toEqual(["dairy", "peanut", "fish"]); // known canonical first, unknown kept
    expect(r.budget).toBe(350);
  });
  it("rejects absurd budgets and over-long inputs", () => {
    expectDomainError(() => parseOrThrow(signupSchema, { ...ok, budget: 0 }), "VALIDATION_ERROR");
    expectDomainError(() => parseOrThrow(signupSchema, { ...ok, budget: 1e9 }), "VALIDATION_ERROR");
    expectDomainError(() => parseOrThrow(signupSchema, { ...ok, allergens: Array(21).fill("egg") }), "VALIDATION_ERROR");
    expectDomainError(() => parseOrThrow(signupSchema, { ...ok, password: "x".repeat(129) }), "VALIDATION_ERROR");
  });
});

describe("loginSchema", () => {
  it("requires both fields", () => {
    expectDomainError(() => parseOrThrow(loginSchema, { email: "a@b.co" }), "VALIDATION_ERROR");
    expect(parseOrThrow(loginSchema, { email: "A@B.co", password: "x" }).email).toBe("a@b.co");
  });
});

describe("diet words", () => {
  it("maps friendly spellings to the four canonical diets", () => {
    expect(normalizeDietInput("Non-Veg")).toBe("nonveg");
    expect(normalizeDietInput("non veg")).toBe("nonveg");
    expect(normalizeDietInput("EGG")).toBe("eggetarian");
    expect(normalizeDietInput("jain")).toBe("jain");
    expect(normalizeDietInput(42)).toBe(42);
    expect(normalizeDietInput("pescatarian")).toBe("pescatarian"); // left alone, then rejected by the enum
  });
});

describe("profileUpdateSchema", () => {
  it("accepts a partial update", () => {
    expect(parseOrThrow(profileUpdateSchema, { budget: 800 })).toEqual({ budget: 800 });
  });
  it("rejects an empty update and invalid values", () => {
    expectDomainError(() => parseOrThrow(profileUpdateSchema, {}), "VALIDATION_ERROR");
    expectDomainError(() => parseOrThrow(profileUpdateSchema, { diet: "pescatarian" }), "VALIDATION_ERROR");
    expectDomainError(() => parseOrThrow(profileUpdateSchema, { lat: 200 }), "VALIDATION_ERROR");
  });
});

describe("evalTokenSchema [AUTH-05]", () => {
  it("accepts the exact documented body", () => {
    const r = parseOrThrow(evalTokenSchema, { diet: "jain", allergens: ["peanut", "tree_nut"], city: "Pune", budget: 400 });
    expect(r).toEqual({ diet: "jain", allergens: ["peanut", "tree_nut"], city: "Pune", budget: 400 });
  });
  it("accepts all four diets", () => {
    for (const d of ["veg", "jain", "eggetarian", "nonveg"]) expect(parseOrThrow(evalTokenSchema, { diet: d }).diet).toBe(d);
  });
  it("fills defaults for a nearly empty body", () => {
    expect(parseOrThrow(evalTokenSchema, {})).toEqual({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 500 });
  });
  it("is forgiving: odd city kept, junk budget -> 500, single-string allergen, extra keys ignored", () => {
    const r = parseOrThrow(evalTokenSchema, { city: "Gotham", budget: "abc", allergens: "peanut", extra: true });
    expect(r.city).toBe("Gotham");
    expect(r.budget).toBe(500);
    expect(r.allergens).toEqual(["peanut"]);
  });
  it("still rejects an invalid diet", () => {
    expectDomainError(() => parseOrThrow(evalTokenSchema, { diet: "carnivore" }), "VALIDATION_ERROR");
  });
});
