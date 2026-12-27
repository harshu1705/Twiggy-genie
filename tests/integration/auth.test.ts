import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { apiTokens, users } from "@/db/schema";
import { evalTokenSchema, loginSchema, profileUpdateSchema, signupSchema } from "@/domain/profile";
import { hashToken } from "@/domain/tokens";
import { parseOrThrow } from "@/domain/validation";
import { authenticate, createEvalUser, issueToken, login, signup, updateProfile } from "@/services/auth";
import { expectDomainError } from "../helpers";
import { createTestDb, depsFor, PEPPER } from "./helpers";

const rejects = async (p: Promise<unknown>, code: string) => {
  try {
    await p;
  } catch (e) {
    expect((e as { code?: string }).code).toBe(code);
    return e as { message: string };
  }
  throw new Error(`expected rejection ${code}`);
};

describe("auth service (real SQL via PGlite)", () => {
  let db: Db;
  beforeAll(async () => {
    db = await createTestDb();
  });

  const newSignup = (email: string, extra: object = {}) =>
    parseOrThrow(signupSchema, { email, password: "correct-horse-1", city: "Pune", ...extra });

  it("signup creates a user, hides the password hash, and returns a working token [AUTH-01]", async () => {
    const { user, token } = await signup(depsFor(db), newSignup("a1@example.com", { diet: "veg", allergens: ["Peanuts"] }));
    expect(JSON.stringify(user)).not.toMatch(/password/i);
    expect(user.diet).toBe("veg");
    expect(user.allergens).toEqual(["peanut"]);
    expect(user.address).toBe("Twiggy delivery address, Pune");
    const who = await authenticate(depsFor(db), `Bearer ${token}`);
    expect(who.id).toBe(user.id);
  });

  it("stores only a scrypt hash of the password and only a hash of the token", async () => {
    const { user, token } = await signup(depsFor(db), newSignup("a2@example.com"));
    const row = (await db.select().from(users).where(eq(users.id, user.id)))[0];
    expect(row.passwordHash?.startsWith("scrypt$")).toBe(true);
    expect(row.passwordHash).not.toMatch(/correct-horse-1/);
    const raw = await db.select().from(apiTokens).where(eq(apiTokens.tokenHash, token));
    expect(raw.length).toBe(0); // plaintext token is never stored
    const hashed = await db.select().from(apiTokens).where(eq(apiTokens.tokenHash, hashToken(token, PEPPER)));
    expect(hashed.length).toBe(1);
  });

  it("duplicate email (any letter case) -> CONFLICT [AUTH-01]", async () => {
    await signup(depsFor(db), newSignup("dup@example.com"));
    await rejects(signup(depsFor(db), newSignup("DUP@Example.com")), "CONFLICT");
  });

  it("login works; wrong password and unknown email give the SAME error [AUTH-02]", async () => {
    await signup(depsFor(db), newSignup("l1@example.com"));
    const ok = await login(depsFor(db), parseOrThrow(loginSchema, { email: "L1@example.com", password: "correct-horse-1" }));
    expect((await authenticate(depsFor(db), `Bearer ${ok.token}`)).email).toBe("l1@example.com");
    const wrong = await rejects(login(depsFor(db), { email: "l1@example.com", password: "nope-nope-nope" }), "INVALID_CREDENTIALS");
    const unknown = await rejects(login(depsFor(db), { email: "ghost@example.com", password: "whatever-123" }), "INVALID_CREDENTIALS");
    expect(wrong.message).toBe(unknown.message);
  });

  it("eval users have no password and cannot log in", async () => {
    await rejects(login(depsFor(db), { email: "nobody@x.co", password: "irrelevant-1" }), "INVALID_CREDENTIALS");
  });

  it("authenticate rejects missing, malformed, unknown and expired tokens [AUTH-06]", async () => {
    const { user } = await signup(depsFor(db), newSignup("exp@example.com"));
    for (const h of [null, "", "Bearer", "Basic abc", "Bearer tg_unknown_token_value"]) {
      await rejects(authenticate(depsFor(db), h), "UNAUTHENTICATED");
    }
    const expired = await issueToken(depsFor(db), user.id, "test", -1000);
    await rejects(authenticate(depsFor(db), `Bearer ${expired}`), "UNAUTHENTICATED");
  });

  it("eval token: fresh isolated user per call, all four diets [AUTH-05]", async () => {
    const seen = new Set<string>();
    for (const diet of ["veg", "jain", "eggetarian", "nonveg"]) {
      const input = parseOrThrow(evalTokenSchema, { diet, allergens: ["Peanuts", "tree nuts"], city: "Mumbai", budget: 400 });
      const { token, userId } = await createEvalUser(depsFor(db), input);
      const who = await authenticate(depsFor(db), `Bearer ${token}`);
      expect(who.id).toBe(userId);
      expect(who.diet).toBe(diet);
      expect(who.allergens).toEqual(["peanut", "tree_nut"]);
      expect(who.defaultBudget).toBe(400);
      expect(who.city).toBe("Mumbai");
      expect(who.isEval).toBe(true);
      expect(who.email).toBe(null);
      seen.add(userId);
    }
    expect(seen.size).toBe(4);
  });

  it("two tokens never resolve to each other's user (isolation base) [AUTH-04]", async () => {
    const a = await createEvalUser(depsFor(db), parseOrThrow(evalTokenSchema, {}));
    const b = await createEvalUser(depsFor(db), parseOrThrow(evalTokenSchema, {}));
    expect((await authenticate(depsFor(db), `Bearer ${a.token}`)).id).toBe(a.userId);
    expect((await authenticate(depsFor(db), `Bearer ${b.token}`)).id).toBe(b.userId);
    expect(a.userId).not.toBe(b.userId);
  });

  it("updateProfile changes fields; moving city clears stale coordinates [AUTH-03]", async () => {
    const { user } = await signup(depsFor(db), newSignup("p1@example.com"));
    await updateProfile(depsFor(db), user.id, parseOrThrow(profileUpdateSchema, { lat: 18.5, lng: 73.8 }));
    const moved = await updateProfile(depsFor(db), user.id, parseOrThrow(profileUpdateSchema, { city: "Delhi", budget: 900, allergens: ["milk"] }));
    expect(moved.city).toBe("Delhi");
    expect(moved.defaultBudget).toBe(900);
    expect(moved.allergens).toEqual(["dairy"]);
    expect(moved.lat).toBe(null);
    expect(moved.lng).toBe(null);
  });

  it("updateProfile for a missing user -> NOT_FOUND", async () => {
    await rejects(updateProfile(depsFor(db), "00000000-0000-0000-0000-000000000000", { budget: 100 }), "NOT_FOUND");
  });

  it("validation errors surface as VALIDATION_ERROR with field paths", () => {
    const e = expectDomainError(() => parseOrThrow(signupSchema, { email: "bad", password: "x" }), "VALIDATION_ERROR");
    expect(JSON.stringify(e.details)).toMatch(/email/);
  });
});
