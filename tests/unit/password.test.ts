import { describe, it, expect } from "vitest";
import { dummyHash, hashPassword, verifyPassword } from "../../src/domain/password";

describe("password hashing [AUTH-01]", () => {
  it("round-trips and rejects the wrong password", async () => {
    const h = await hashPassword("correct horse battery");
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("correct horse batter", h)).toBe(false);
    expect(await verifyPassword("", h)).toBe(false);
  });
  it("never stores the password and salts every hash differently", async () => {
    const a = await hashPassword("same-password-1");
    const b = await hashPassword("same-password-1");
    expect(a).not.toBe(b);
    expect(a).not.toMatch(/same-password-1/);
    expect(a.startsWith("scrypt$")).toBe(true);
  });
  it("treats unicode-equivalent passwords as equal (NFKC)", async () => {
    const h = await hashPassword("caf\u00e9-password");
    expect(await verifyPassword("cafe\u0301-password", h)).toBe(true);
  });
  it("returns false (not an exception) for malformed stored hashes", async () => {
    for (const bad of ["", "plain", "scrypt$1$2$3$4", "bcrypt$a$b$c$d$e", "scrypt$x$8$1$AAAA$AAAA", "scrypt$16384$8$1$$"]) {
      expect(await verifyPassword("anything", bad)).toBe(false);
    }
  });
  it("dummyHash is a valid hash that no normal password matches", async () => {
    const d = await dummyHash();
    expect(d.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("password123", d)).toBe(false);
  });
});
