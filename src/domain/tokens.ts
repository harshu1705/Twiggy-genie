// src/domain/tokens.ts
// Bearer tokens: random, shown once, stored only as an HMAC (keyed with a server secret).

import { createHmac, randomBytes } from "node:crypto";

export const TOKEN_PREFIX = "tg_";
export const LOGIN_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const EVAL_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function generateToken(rand: (n: number) => Buffer = randomBytes): string {
  return TOKEN_PREFIX + rand(32).toString("base64url");
}

export function hashToken(token: string, pepper: string): string {
  return createHmac("sha256", pepper).update(token).digest("hex");
}

/** Extracts the token from an "Authorization: Bearer <token>" header, or null. */
export function parseBearer(header: string | null | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!m || m[1].length > 200) return null;
  return m[1];
}
