// src/services/auth.ts
// Accounts, tokens and profiles. Every function takes explicit dependencies (db, pepper)
// so tests can run it against an in-process Postgres.

import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { apiTokens, cities, users } from "@/db/schema";
import { DEFAULT_CITY } from "@/domain/cities";
import { DomainError, isUniqueViolation } from "@/domain/errors";
import type { LatLng } from "@/domain/eta";
import { defaultAddress } from "@/domain/location";
import { dummyHash, hashPassword, verifyPassword } from "@/domain/password";
import type { EvalTokenInput, LoginInput, ProfileUpdate, SignupInput } from "@/domain/profile";
import { EVAL_TOKEN_TTL_MS, LOGIN_TOKEN_TTL_MS, generateToken, hashToken, parseBearer } from "@/domain/tokens";

export interface AuthDeps {
  db: Db;
  pepper: string;
  now?: () => Date;
}
const clock = (d: AuthDeps) => (d.now ?? (() => new Date()))();

export type UserRow = typeof users.$inferSelect;

export interface PublicUser {
  id: string; email: string | null; name: string | null;
  diet: UserRow["diet"]; allergens: string[]; defaultBudget: number;
  city: string | null; address: string | null; lat: number | null; lng: number | null;
  isEval: boolean; createdAt: Date;
}

/** Never expose the password hash. */
export function toPublicUser(u: UserRow): PublicUser {
  return {
    id: u.id, email: u.email, name: u.name, diet: u.diet, allergens: u.allergens,
    defaultBudget: u.defaultBudget, city: u.city, address: u.address, lat: u.lat, lng: u.lng,
    isEval: u.isEval, createdAt: u.createdAt,
  };
}

/** Creates a token, stores only its hash, returns the plaintext (the only time it exists). */
export async function issueToken(deps: AuthDeps, userId: string, label: string, ttlMs: number): Promise<string> {
  const token = generateToken();
  await deps.db.insert(apiTokens).values({
    userId,
    tokenHash: hashToken(token, deps.pepper),
    label,
    expiresAt: new Date(clock(deps).getTime() + ttlMs),
  });
  return token;
}

export async function signup(deps: AuthDeps, input: SignupInput): Promise<{ user: PublicUser; token: string }> {
  const passwordHash = await hashPassword(input.password);
  const city = input.city ?? DEFAULT_CITY;
  let row: UserRow;
  try {
    const inserted = await deps.db
      .insert(users)
      .values({
        email: input.email,
        passwordHash,
        name: input.name ?? null,
        diet: input.diet,
        allergens: input.allergens,
        defaultBudget: input.budget,
        city,
        address: input.address ?? defaultAddress(city),
      })
      .returning();
    row = inserted[0];
  } catch (e) {
    if (isUniqueViolation(e)) {
      throw new DomainError("CONFLICT", "An account with this email already exists.", { hint: "Log in instead." });
    }
    throw e;
  }
  const token = await issueToken(deps, row.id, "signup", LOGIN_TOKEN_TTL_MS);
  return { user: toPublicUser(row), token };
}

export async function login(deps: AuthDeps, input: LoginInput): Promise<{ user: PublicUser; token: string }> {
  const found = await deps.db.select().from(users).where(eq(users.email, input.email)).limit(1);
  const row = found[0];
  // Always do the expensive hash check, even for unknown emails, so timing does not reveal who has an account.
  const ok = await verifyPassword(input.password, row?.passwordHash ?? (await dummyHash()));
  if (!row || !row.passwordHash || !ok) {
    throw new DomainError("INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  const token = await issueToken(deps, row.id, "login", LOGIN_TOKEN_TTL_MS);
  return { user: toPublicUser(row), token };
}

/** Resolves "Authorization: Bearer ..." to a user, or throws UNAUTHENTICATED. */
export async function authenticate(deps: AuthDeps, authorizationHeader: string | null | undefined): Promise<UserRow> {
  const unauth = () =>
    new DomainError("UNAUTHENTICATED", "A valid bearer token is required.", {
      hint: "Send the header 'Authorization: Bearer <token>'. Get a token by logging in or from POST /api/eval/token.",
    });
  const token = parseBearer(authorizationHeader);
  if (!token) throw unauth();

  const rows = await deps.db
    .select({ user: users, expiresAt: apiTokens.expiresAt })
    .from(apiTokens)
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .where(eq(apiTokens.tokenHash, hashToken(token, deps.pepper)))
    .limit(1);
  const hit = rows[0];
  if (!hit) throw unauth();
  if (hit.expiresAt && hit.expiresAt.getTime() <= clock(deps).getTime()) throw unauth();
  return hit.user;
}

/** Creates a brand-new isolated user from a profile and returns a bearer token for it (AUTH-05). */
export async function createEvalUser(deps: AuthDeps, input: EvalTokenInput): Promise<{ token: string; userId: string }> {
  const inserted = await deps.db
    .insert(users)
    .values({
      email: null,
      passwordHash: null,
      diet: input.diet,
      allergens: input.allergens,
      defaultBudget: input.budget,
      city: input.city,
      address: defaultAddress(input.city),
      isEval: true,
    })
    .returning();
  const row = inserted[0];
  const token = await issueToken(deps, row.id, "eval", EVAL_TOKEN_TTL_MS);
  return { token, userId: row.id };
}

export async function updateProfile(deps: AuthDeps, userId: string, patch: ProfileUpdate): Promise<PublicUser> {
  const set: Partial<typeof users.$inferInsert> = {};
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.diet !== undefined) set.diet = patch.diet;
  if (patch.allergens !== undefined) set.allergens = patch.allergens;
  if (patch.city !== undefined) set.city = patch.city;
  if (patch.address !== undefined) set.address = patch.address;
  if (patch.budget !== undefined) set.defaultBudget = patch.budget;
  if (patch.lat !== undefined) set.lat = patch.lat;
  if (patch.lng !== undefined) set.lng = patch.lng;
  // Moving city without new coordinates: old coordinates would be wrong, so clear them.
  if (patch.city !== undefined && patch.lat === undefined && patch.lng === undefined) {
    set.lat = null;
    set.lng = null;
  }
  const updated = await deps.db.update(users).set(set).where(eq(users.id, userId)).returning();
  if (!updated[0]) throw new DomainError("NOT_FOUND", "User not found.");
  return toPublicUser(updated[0]);
}

export async function getCityCentroids(db: Db): Promise<Map<string, LatLng>> {
  const rows = await db.select().from(cities);
  return new Map(rows.map((r) => [r.name, { lat: r.lat, lng: r.lng }]));
}
