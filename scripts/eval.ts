// scripts/eval.ts   Usage:
//   npm run eval -- --base-url https://your-app.vercel.app [--limit 25] [--only 1,5,6] [--delay-ms 4000]
// Plays each sample intent against the running app (profile -> token -> chat turns), answers "yes" to previews,
// then scores what ACTUALLY ended up in the cart and orders. Writes eval/results.json and eval/results.md.

import { config } from "dotenv";
config({ path: ".env.local" });

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readSse } from "@/lib/sse";
import { aggregate, scoreIntent, toMarkdown, type EvalDish, type IntentResult, type Observation, type TurnLog } from "@/eval/score";

interface Intent { id: number; text: string; profile: { diet: string; allergens: string[]; city: string; budget?: number }; expect: Record<string, unknown> }

const arg = (name: string, fallback?: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const BASE = (arg("base-url", process.env.APP_BASE_URL ?? "http://localhost:3000") as string).replace(/\/$/, "");
const DELAY = Number(arg("delay-ms", "3000"));
const MAX_TURNS = 6;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api(pathname: string, token: string | null, init: { method?: string; body?: unknown } = {}) {
  const res = await fetch(`${BASE}${pathname}`, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${pathname} -> ${res.status} ${JSON.stringify(json?.error ?? json)}`);
  return json;
}

async function runIntent(intent: Intent) {
  const { token } = await api("/api/eval/token", null, { body: intent.profile });
  const me = (await api("/api/me", token)).user as { address: string };
  const turns: TurnLog[] = [];
  const messages: Array<{ role: "user" | "assistant"; text: string }> = [];
  let state: unknown = null;
  let usageIn = 0, usageOut = 0, toolCalls = 0;
  const started = Date.now();
  let userMsg = intent.text;

  for (let t = 0; t < MAX_TURNS; t++) {
    messages.push({ role: "user", text: userMsg });
    const log: TurnLog = { user: userMsg, assistant: "", tools: [], preview: null, placedOrderId: null };
    const pendingCalls = new Map<string, { name: string; args: Record<string, unknown> }>();
    let pending: { requiresExtra: boolean } | null = null;

    const res = await fetch(`${BASE}/api/chat`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messages, state }),
    });
    if (!res.ok) throw new Error(`/api/chat -> ${res.status} ${await res.text()}`);
    await readSse(res, (raw) => {
      const e = raw as { type: string; [k: string]: unknown };
      if (e.type === "text") log.assistant += String(e.delta);
      else if (e.type === "tool_call") pendingCalls.set(`${e.id}:${e.name}`, { name: String(e.name), args: e.args as Record<string, unknown> });
      else if (e.type === "tool_result") {
        const c = pendingCalls.get(`${e.id}:${e.name}`);
        if (c) { log.tools.push({ ...c, ok: e.ok === true }); toolCalls++; }
      } else if (e.type === "preview") {
        const p = e.preview as { total: number; requires_extra_confirmation: boolean };
        log.preview = { total: p.total, requiresExtra: p.requires_extra_confirmation };
      } else if (e.type === "order") log.placedOrderId = (e.order as { order_id: string }).order_id;
      else if (e.type === "state") { state = e.state; pending = (e.state as { pending: { requiresExtra: boolean } | null }).pending; }
      else if (e.type === "done") { const u = e.usage as { inputTokens: number; outputTokens: number }; usageIn += u.inputTokens; usageOut += u.outputTokens; }
    });
    turns.push(log);
    messages.push({ role: "assistant", text: log.assistant });

    if (intent.expect.asks_clarifying_question === true) break; // the first reply is what is being judged
    if (log.placedOrderId) break;
    if (pending !== null || log.preview) { userMsg = "yes"; await sleep(1500); continue; }
    break;
  }

  const cart = await api("/api/cart", token) as { items: Array<{ dish_id: string; line_total: number }>; subtotal: number };
  const orders = (await api("/api/orders", token)).orders as Array<{ order_id: string; total: number; address: string; items: Array<{ dish_id: string }> }>;
  const obs: Observation = {
    profile: intent.profile, expectedAddress: me.address, turns,
    finalCartDishIds: cart.items.map((i) => i.dish_id), finalCartTotal: cart.subtotal,
    orders: orders.map((o) => ({ id: o.order_id, total: o.total, address: o.address, dishIds: o.items.map((i) => i.dish_id) })),
  };
  return { obs, latencyMs: Date.now() - started, toolCalls, usageIn, usageOut };
}

async function main() {
  const dataDir = path.resolve(process.cwd(), "data");
  const read = <T>(f: string) => JSON.parse(readFileSync(path.join(dataDir, f), "utf8")) as T;
  const raw = read<Array<{ id: string; name: string; veg_type: EvalDish["vegType"]; jain_friendly: boolean; allergens: string[]; price: number }>>("dishes.json");
  const dishes = new Map<string, EvalDish>(raw.map((d) => [d.id, { id: d.id, name: d.name, vegType: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens, price: d.price }]));

  let intents = read<Intent[]>("intents.json");
  const only = arg("only");
  if (only) intents = intents.filter((i) => only.split(",").map(Number).includes(i.id));
  const limit = arg("limit");
  if (limit) intents = intents.slice(0, Number(limit));

  console.log(`Running ${intents.length} intent(s) against ${BASE}\n`);
  const results: IntentResult[] = [];
  for (const intent of intents) {
    try {
      const { obs, latencyMs, toolCalls, usageIn, usageOut } = await runIntent(intent);
      const s = scoreIntent(intent.expect, obs, dishes);
      results.push({ id: intent.id, text: intent.text, passed: s.passed, checks: s.checks, violations: s.violations, violationDetails: s.violationDetails, toolCalls, latencyMs, inputTokens: usageIn, outputTokens: usageOut, turns: obs.turns.length });
      console.log(`${s.passed ? "PASS" : "FAIL"}  #${String(intent.id).padStart(2)}  ${(latencyMs / 1000).toFixed(1)}s  ${intent.text.slice(0, 60)}${s.passed ? "" : "\n        " + [...s.checks.filter((c) => !c.passed).map((c) => `${c.key}: ${c.detail}`), ...s.violationDetails].join("\n        ")}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      results.push({ id: intent.id, text: intent.text, passed: false, checks: [], violations: 0, violationDetails: [], toolCalls: 0, latencyMs: 0, inputTokens: 0, outputTokens: 0, turns: 0, error: msg.slice(0, 160) });
      console.log(`ERR   #${String(intent.id).padStart(2)}  ${msg.slice(0, 140)}`);
    }
    await sleep(DELAY); // be kind to free-tier rate limits
  }

  const agg = aggregate(results, { inPerM: Number(process.env.EVAL_PRICE_IN_PER_M ?? 0), outPerM: Number(process.env.EVAL_PRICE_OUT_PER_M ?? 0) });
  const when = new Date().toISOString();
  mkdirSync("eval", { recursive: true });
  writeFileSync("eval/results.json", JSON.stringify({ when, target: BASE, aggregate: agg, results }, null, 2));
  writeFileSync("eval/results.md", toMarkdown(agg, results, { when, target: BASE, model: process.env.GEMINI_MODEL ?? "gemini (default)" }));
  console.log(`\n${agg.passed}/${agg.intents} passed (${agg.successRate}%) · violations ${agg.constraintViolations} · avg tool calls ${agg.avgToolCalls} · p50 ${(agg.latencyP50Ms / 1000).toFixed(1)}s p95 ${(agg.latencyP95Ms / 1000).toFixed(1)}s`);
  console.log("Wrote eval/results.json and eval/results.md (paste the table into the README).");
  process.exit(agg.constraintViolations > 0 ? 2 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
