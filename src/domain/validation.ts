// src/domain/validation.ts
import type { z } from "zod";
import { DomainError } from "./errors";

/** Parses with a zod schema; on failure throws a VALIDATION_ERROR listing every bad field. */
export function parseOrThrow<S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  throw new DomainError("VALIDATION_ERROR", "The request has invalid fields.", {
    hint: "Fix the listed fields and try again.",
    details: {
      issues: result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    },
  });
}
