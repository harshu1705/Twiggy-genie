import { describe, it, expect } from "vitest";
import { isDietAllowed, type Diet } from "../../src/domain/diet";

const veg = { vegType: "veg", jainFriendly: false } as const;
const vegJain = { vegType: "veg", jainFriendly: true } as const;
const egg = { vegType: "egg", jainFriendly: false } as const;
const nonveg = { vegType: "nonveg", jainFriendly: false } as const;

describe("isDietAllowed [GRD-03]", () => {
  const table: Array<[Diet, boolean, boolean, boolean, boolean]> = [
    //  diet        veg    vegJain egg    nonveg
    ["veg", true, true, false, false],
    ["jain", false, true, false, false],
    ["eggetarian", true, true, true, false],
    ["nonveg", true, true, true, true],
  ];
  for (const [diet, a, b, c, d] of table) {
    it(`${diet} diet matrix`, () => {
      expect(isDietAllowed(diet, veg)).toBe(a);
      expect(isDietAllowed(diet, vegJain)).toBe(b);
      expect(isDietAllowed(diet, egg)).toBe(c);
      expect(isDietAllowed(diet, nonveg)).toBe(d);
    });
  }

  it("never lets inconsistent data (jain-flagged non-veg) through for jain or veg", () => {
    const corrupt = { vegType: "nonveg", jainFriendly: true } as const;
    expect(isDietAllowed("jain", corrupt)).toBe(false);
    expect(isDietAllowed("veg", corrupt)).toBe(false);
  });
});
