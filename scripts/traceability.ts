// scripts/traceability.ts   Usage: npm run trace
// Reads every requirement ID from docs/BRS.md and reports where each one is exercised:
// automated tests (tests/), implementation (src/), or manual-only (docs/VERIFY.md).
// Exit code 1 if any requirement has no automated test AND no manual check.

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? (f === "node_modules" ? [] : walk(p)) : [p];
  });
const read = (files: string[]) => files.map((f) => ({ f, text: readFileSync(f, "utf8") }));

const brs = readFileSync("docs/BRS.md", "utf8");
// IDs appear in the first column of the requirement tables: | AUTH-01 | ...
const ids = [...new Set([...brs.matchAll(/^\|\s*((?:AUTH|CAT|CART|ORD|MCP|AGT|GRD|EVL|ENG)-\d{2})\s*\|/gm)].map((m) => m[1]))];

const tests = read(walk("tests").filter((f) => f.endsWith(".ts")));
const src = read(walk("src").filter((f) => /\.(ts|tsx)$/.test(f)));
const verify = readFileSync("docs/VERIFY.md", "utf8");

const rows = ids.map((id) => {
  const t = tests.filter((x) => x.text.includes(id)).map((x) => path.basename(x.f));
  const s = src.filter((x) => x.text.includes(id)).length;
  const m = verify.includes(id);
  return { id, tests: [...new Set(t)], src: s, manual: m };
});

const pad = (s: string, n: number) => s.padEnd(n);
console.log(pad("REQ", 9), pad("AUTOMATED TESTS", 46), pad("IN CODE", 8), "MANUAL");
for (const r of rows) console.log(pad(r.id, 9), pad(r.tests.join(", ") || "-", 46), pad(r.src ? "yes" : "-", 8), r.manual ? "yes" : "-");

const uncovered = rows.filter((r) => r.tests.length === 0 && !r.manual);
const manualOnly = rows.filter((r) => r.tests.length === 0 && r.manual);
console.log(`\n${ids.length} requirements | ${rows.filter((r) => r.tests.length).length} with automated tests | ${manualOnly.length} manual-only | ${uncovered.length} UNCOVERED`);
if (uncovered.length) console.log("UNCOVERED:", uncovered.map((r) => r.id).join(", "));
process.exit(uncovered.length ? 1 : 0);
