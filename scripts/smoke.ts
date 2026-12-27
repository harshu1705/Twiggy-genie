// scripts/smoke.ts   Usage:  npm run smoke -- --base-url https://your-app.vercel.app
// A fast end-to-end check of the LIVE deployment through the MCP endpoint (no LLM needed).
// Run it after every deploy, and weekly until 31 Jan.

const BASE = (() => {
  const i = process.argv.indexOf("--base-url");
  return ((i >= 0 ? process.argv[i + 1] : process.env.APP_BASE_URL) ?? "http://localhost:3000").replace(/\/$/, "");
})();

let failures = 0;
const check = (ok: boolean, label: string, extra = "") => { if (!ok) failures++; console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && extra ? "  ->  " + extra : ""}`); };

// Just the parts of an MCP result this script reads.
interface Rpc {
  isError?: boolean; content: Array<{ text: string }>; structuredContent?: unknown;
  serverInfo?: { name?: string }; tools?: Array<{ name: string }>;
}
interface ToolOut {
  restaurants?: Array<{ id: string; top_matches?: Array<{ dish_id: string }> }>;
  dishes?: Array<{ id: string; safe_for_you: boolean }>;
  items?: unknown[]; confirmation_id?: string; status?: string; order_id?: string;
  error?: { code?: string };
}

let rpcId = 0;
async function rpc(token: string | null, method: string, params?: object) {
  const res = await fetch(`${BASE}/mcp`, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  return { status: res.status, json: (await res.json().catch(() => null)) as { result?: Rpc; error?: unknown } | null };
}
const tool = async (token: string, name: string, args: object = {}) => {
  const { json } = await rpc(token, "tools/call", { name, arguments: args });
  const r = json?.result;
  return { isError: r?.isError === true, data: (r?.isError ? JSON.parse(r.content[0].text) : r?.structuredContent) as ToolOut };
};

async function main() {
  console.log(`Smoke test against ${BASE}\n`);
  const health = await fetch(`${BASE}/api/health`).then((r) => r.status).catch(() => 0);
  check(health === 200, "GET /api/health is 200", String(health));

  const tokRes = await fetch(`${BASE}/api/eval/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }) });
  const { token } = (await tokRes.json()) as { token: string };
  check(tokRes.status === 200 && typeof token === "string", "POST /api/eval/token returns {token}");

  const noAuth = await rpc(null, "initialize", { protocolVersion: "2025-06-18" });
  check(noAuth.status === 401, "MCP without a token is 401", String(noAuth.status));
  const init = await rpc(token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } });
  check(init.json?.result?.serverInfo?.name === "twiggy-genie", "MCP initialize works");
  const list = await rpc(token, "tools/list");
  const names: string[] = (list.json?.result?.tools ?? []).map((t) => t.name);
  check(["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"].every((n) => names.includes(n)) && names.length === 8, "tools/list has exactly the 8 tools", names.join(","));

  const search = await tool(token, "search_restaurants", { veg_only: true, limit: 5 });
  const match = search.data?.restaurants?.[0]?.top_matches?.[0];
  check(!search.isError && !!match, "search_restaurants finds a safe dish", JSON.stringify(search.data).slice(0, 150));
  if (!match) return;

  const unsafe = await tool(token, "get_menu", { restaurant_id: search.data.restaurants![0].id }).then((m) => m.data?.dishes?.find((d) => !d.safe_for_you));
  if (unsafe) {
    const refused = await tool(token, "add_to_cart", { dish_id: unsafe.id });
    check(refused.isError && /CONFLICT|MISMATCH/.test(refused.data?.error?.code ?? ""), `unsafe dish ${unsafe.id} is refused`, JSON.stringify(refused.data).slice(0, 150));
  }

  const added = await tool(token, "add_to_cart", { dish_id: match.dish_id, quantity: 1 });
  check(!added.isError && added.data?.items?.length === 1, "add_to_cart adds a safe dish");

  const early = await tool(token, "place_order", { confirmation_id: "cnf_doesnotexist0000000000" });
  check(early.isError && early.data?.error?.code === "CONFIRMATION_INVALID", "place_order with a made-up id is refused");

  const preview = await tool(token, "preview_order");
  check(!preview.isError && /^cnf_/.test(preview.data?.confirmation_id ?? ""), "preview_order returns a confirmation id");
  const other = (await (await fetch(`${BASE}/api/eval/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json()) as { token: string };
  const stolen = await tool(other.token, "place_order", { confirmation_id: preview.data.confirmation_id });
  check(stolen.isError && stolen.data?.error?.code === "CONFIRMATION_INVALID", "another user cannot use my confirmation id");

  const placed = await tool(token, "place_order", { confirmation_id: preview.data.confirmation_id });
  check(!placed.isError && placed.data?.status === "PLACED", "place_order with the real id works");
  const replay = await tool(token, "place_order", { confirmation_id: preview.data.confirmation_id });
  check(replay.isError && replay.data?.error?.code === "CONFIRMATION_ALREADY_USED", "replaying the id is refused");

  const orderId = placed.data?.order_id;
  const tracked = await tool(token, "track_order", { order_id: orderId });
  check(!tracked.isError && !!tracked.data?.status, `track_order works (${tracked.data?.status})`);
  const foreign = await tool(other.token, "track_order", { order_id: orderId });
  check(foreign.isError && foreign.data?.error?.code === "NOT_FOUND", "another user cannot see my order");
  const cancelled = await tool(token, "cancel_order", { order_id: orderId });
  check(cancelled.isError ? cancelled.data?.error?.code === "CANCEL_NOT_ALLOWED" : cancelled.data?.status === "CANCELLED", "cancel_order obeys the lifecycle rules");
}

main().then(() => { console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed"); process.exit(failures ? 1 : 0); }, (e) => { console.error(e); process.exit(1); });
