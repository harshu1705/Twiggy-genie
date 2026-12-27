import { describe, it, expect } from "vitest";
import { generateToken, hashToken, parseBearer, TOKEN_PREFIX } from "../../src/domain/tokens";

describe("tokens [AUTH-02, AUTH-05]", () => {
  it("generates unique, prefixed, url-safe tokens with 256 bits of randomness", () => {
    const a = generateToken();
    expect(a).toMatch(/^tg_[A-Za-z0-9_-]{43}$/);
    expect(a.startsWith(TOKEN_PREFIX)).toBe(true);
    expect(generateToken()).not.toBe(a);
  });
  it("hashes deterministically with the pepper, differently per pepper", () => {
    const t = "tg_abc";
    expect(hashToken(t, "pepper-one-1234567")).toBe(hashToken(t, "pepper-one-1234567"));
    expect(hashToken(t, "pepper-one-1234567")).not.toBe(hashToken(t, "pepper-two-1234567"));
    expect(hashToken(t, "pepper-one-1234567")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t, "pepper-one-1234567")).not.toMatch(/abc/);
  });
  it("parses Bearer headers", () => {
    expect(parseBearer("Bearer tg_x")).toBe("tg_x");
    expect(parseBearer("bearer   tg_x  ")).toBe("tg_x");
  });
  it("rejects anything that is not a clean Bearer header", () => {
    for (const bad of [null, undefined, "", "Bearer", "Bearer ", "Basic abc", "tg_x", "Bearer a b", "Bearer " + "x".repeat(201)]) {
      expect(parseBearer(bad)).toBe(null);
    }
  });
});
