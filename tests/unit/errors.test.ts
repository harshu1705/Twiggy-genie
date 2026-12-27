import { describe, it, expect } from "vitest";
import { DomainError, HTTP_STATUS, isUniqueViolation, toHttpError } from "../../src/domain/errors";

describe("HTTP mapping", () => {
  it("every error code maps to a 4xx status", () => {
    for (const [code, status] of Object.entries(HTTP_STATUS)) {
      expect(status >= 400 && status < 500).toBe(true);
      expect(code.length > 0).toBe(true);
    }
  });
  it("converts a DomainError to status + safe body", () => {
    const r = toHttpError(new DomainError("CONFLICT", "taken", { hint: "log in instead" }));
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("CONFLICT");
    expect(r.body.error.hint).toBe("log in instead");
  });
  it("never leaks details of unexpected errors", () => {
    const r = toHttpError(new Error("password=hunter2 at db.internal:5432"));
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toMatch(/hunter2|5432/);
  });
  it("401 for auth failures, 422 for validation, 429 for rate limits", () => {
    expect(HTTP_STATUS.UNAUTHENTICATED).toBe(401);
    expect(HTTP_STATUS.INVALID_CREDENTIALS).toBe(401);
    expect(HTTP_STATUS.VALIDATION_ERROR).toBe(422);
    expect(HTTP_STATUS.RATE_LIMITED).toBe(429);
  });
});

describe("isUniqueViolation", () => {
  it("detects Postgres 23505 directly and when wrapped", () => {
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
    expect(isUniqueViolation({ message: "wrapped", cause: { code: "23505" } })).toBe(true);
  });
  it("ignores other errors and junk", () => {
    expect(isUniqueViolation({ code: "23503" })).toBe(false);
    expect(isUniqueViolation(new Error("x"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation("23505")).toBe(false);
  });
});
