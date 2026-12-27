// src/domain/errors.ts
// One error type for every business-rule failure. REST and MCP both serialise it
// to { code, message, hint, details } so a model can read it and recover.

export type ErrorCode =
  | "UNAUTHENTICATED"
  | "INVALID_CREDENTIALS"
  | "CONFLICT"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "RATE_LIMITED"
  | "RESTAURANT_CLOSED"
  | "DISH_NOT_FOUND"
  | "DISH_UNAVAILABLE"
  | "ALLERGEN_CONFLICT"
  | "DIET_CONFLICT"
  | "NAME_TAG_MISMATCH"
  | "CART_RESTAURANT_MISMATCH"
  | "CART_EMPTY"
  | "QUANTITY_INVALID"
  | "CONFIRMATION_INVALID"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_STALE"
  | "CONFIRMATION_ALREADY_USED"
  | "HIGH_VALUE_CONFIRMATION_REQUIRED"
  | "ORDER_LIMIT_EXCEEDED"
  | "CANCEL_NOT_ALLOWED";

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly hint?: string;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    opts: { hint?: string; details?: Record<string, unknown> } = {},
  ) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.hint = opts.hint;
    this.details = opts.details;
  }

  toJSON() {
    return { code: this.code, message: this.message, hint: this.hint, details: this.details };
  }
}

/** Every code maps to exactly one HTTP status (the Record type forces us to cover new codes). */
export const HTTP_STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  CONFLICT: 409,
  NOT_FOUND: 404,
  VALIDATION_ERROR: 422,
  RATE_LIMITED: 429,
  RESTAURANT_CLOSED: 409,
  DISH_NOT_FOUND: 404,
  DISH_UNAVAILABLE: 409,
  ALLERGEN_CONFLICT: 409,
  DIET_CONFLICT: 409,
  NAME_TAG_MISMATCH: 409,
  CART_RESTAURANT_MISMATCH: 409,
  CART_EMPTY: 409,
  QUANTITY_INVALID: 422,
  CONFIRMATION_INVALID: 409,
  CONFIRMATION_EXPIRED: 409,
  CONFIRMATION_STALE: 409,
  CONFIRMATION_ALREADY_USED: 409,
  HIGH_VALUE_CONFIRMATION_REQUIRED: 409,
  ORDER_LIMIT_EXCEEDED: 422,
  CANCEL_NOT_ALLOWED: 409,
};

export interface HttpErrorBody {
  error: { code: string; message: string; hint?: string; details?: Record<string, unknown> };
}

/** Converts anything thrown into a safe HTTP response shape. Unknown errors never leak details. */
export function toHttpError(e: unknown): { status: number; body: HttpErrorBody } {
  if (e instanceof DomainError) {
    return {
      status: HTTP_STATUS[e.code],
      body: { error: { code: e.code, message: e.message, hint: e.hint, details: e.details } },
    };
  }
  return {
    status: 500,
    body: { error: { code: "INTERNAL", message: "Something went wrong on our side." } },
  };
}

/** Postgres unique-violation (23505), even when the driver wraps it in another error. */
export function isUniqueViolation(e: unknown): boolean {
  let cur: unknown = e;
  for (let depth = 0; cur && typeof cur === "object" && depth < 5; depth++) {
    if ((cur as { code?: unknown }).code === "23505") return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}
