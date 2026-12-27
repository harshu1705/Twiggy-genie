// src/lib/http.ts
// Small helpers shared by every route handler.

import { getDb } from "@/db/client";
import { DomainError, toHttpError } from "@/domain/errors";
import { authenticate, type AuthDeps } from "@/services/auth";
import type { CommerceDeps } from "@/services/loaders";
import { env } from "./env";

export function authDeps(): AuthDeps {
  return { db: getDb(), pepper: env().TOKEN_PEPPER };
}

export function commerceDeps(): CommerceDeps {
  return { db: getDb(), stageSeconds: env().SIM_STAGE_SECONDS };
}

export function jsonResponse(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

/** Reads a JSON body safely: size-capped, empty body = {}, bad JSON = a clear 422. */
export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.length > 100_000) throw new DomainError("VALIDATION_ERROR", "Request body is too large.");
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new DomainError("VALIDATION_ERROR", "Request body must be valid JSON.");
  }
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

export async function requireUser(req: Request) {
  return authenticate(authDeps(), req.headers.get("authorization"));
}

/** Wraps a handler so every failure becomes a consistent JSON error (and 5xx never leaks details). */
export function route(handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    try {
      return await handler(req);
    } catch (e) {
      const { status, body } = toHttpError(e);
      if (status >= 500) {
        console.error(JSON.stringify({ level: "error", msg: e instanceof Error ? e.message : String(e) }));
      }
      const headers: Record<string, string> = {};
      if (e instanceof DomainError) {
        if (e.code === "UNAUTHENTICATED") headers["WWW-Authenticate"] = "Bearer";
        if (e.code === "RATE_LIMITED") headers["Retry-After"] = String(e.details?.retry_after_seconds ?? 1);
      }
      return Response.json(body, { status, headers });
    }
  };
}
