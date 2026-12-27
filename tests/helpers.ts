import { expect } from "vitest";
import { DomainError } from "../src/domain/errors";

/** Runs fn, expects it to throw a DomainError with this code, and returns the error. */
export function expectDomainError(fn: () => unknown, code: string): DomainError {
  try {
    fn();
  } catch (e) {
    expect(e instanceof DomainError).toBe(true);
    expect((e as DomainError).code).toBe(code);
    return e as DomainError;
  }
  throw new Error(`Expected DomainError ${code} but nothing was thrown`);
}
