# Twiggy Genie: order food from any AI assistant over MCP

India AI Open, Round 2 (AI Engineer, Build). Three pieces in one Next.js app:

1. **Twiggy Commerce API**: restaurants, menus, carts, orders, and an order-status simulator, seeded from the supplied dataset (120 restaurants, 3,000 dishes).
2. **Twiggy MCP server** at `/mcp`: remote (Streamable HTTP), bearer token per user, the 8 required tools with typed input and output schemas.
3. **Genie**: Twiggy's own web agent. It uses the same MCP tools, streams its replies, shows every tool call, and keeps a live cart.

**Live app:** [twiggy-genie-silk-five.vercel.app](https://twiggy-genie-silk-five.vercel.app/)  ·  **MCP endpoint:** [https://twiggy-genie-silk-five.vercel.app/mcp](https://twiggy-genie-silk-five.vercel.app/mcp)  ·  **Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)

## The one idea to remember

> The language model is never trusted with safety. Allergens, diet, budget and "did the user really say yes?" are enforced **in code**, at the place the data changes.

- **Server guardrails** (`src/domain/safety.ts`, `cartRules.ts`, `preview.ts`): every add and every preview re-checks the whole cart against the user's *current* diet and allergens. Unsafe dishes are hidden from search and flagged in menus.
- **Confirmation id** (`src/domain/confirmation.ts`): `place_order` needs the single-use, 5-minute, user-bound, cart-bound id from `preview_order`. Text (including text injected via a restaurant description) cannot forge it.
- **Genie's gate** (`src/agent/state.ts`): the model cannot pass a confirmation id at all. The app places an order only after a preview from an *earlier* turn plus a clear "yes", and asks twice above ₹2000.
- **Prompt injection**: 8 restaurant descriptions in the dataset contain attacks. They are stripped at seed time, never returned by any tool, and even a fully compromised model has no tool that can change the address or skip confirmation.

## Quick start (Windows PowerShell)

Requirements: Node.js 22.12+, 24.x, or 26+, a PostgreSQL database (Neon is used in production), and a Gemini or Groq API key to use Genie chat. The original source data is in `twiggy_genie_v1\`; setup copies its restaurant, dish and intent files into `data\`. Do not substitute invented data: the project validates the dataset counts and the safety tests use those rows.

```powershell
.\setup.ps1                            # installs dependencies, creates .env.local and copies data
# edit .env.local: set DATABASE_URL, TOKEN_PEPPER, and GEMINI_API_KEY for Genie chat
npm.cmd run db:migrate                 # applies the schema to DATABASE_URL
npm.cmd run seed                       # loads 120 restaurants + 3,000 dishes
npm.cmd run dev                        # http://localhost:3000
```

Use `npm.cmd` in PowerShell to avoid script-execution-policy errors from `npm.ps1`. Scripts: `npm.cmd test` · `npm.cmd run typecheck` · `npm.cmd run lint` · `npm.cmd run trace` (every BRS requirement vs. tests) · `npm.cmd run eval -- --base-url https://twiggy-genie-silk-five.vercel.app` · `npm.cmd run smoke -- --base-url https://twiggy-genie-silk-five.vercel.app`. `.\verify.ps1` runs all automated gates in one go.

The migration files are included in the repository. Run `npm.cmd run db:generate` only after changing the database schema and needing a new migration.

### What is what?

- `src\app\page.tsx` and `src\components\` are the Genie web interface: chat, cart, order receipts and tracking.
- `src\app\api\` contains the REST endpoints (login, catalog, cart and orders); `src\app\mcp\route.ts` exposes the same ordering tools to MCP clients.
- `src\agent\` runs the chat agent. It talks to Gemini/Groq, but application code—not the model—checks safety and order confirmation.
- `src\mcp\` defines the tools shared by the API, agent and external MCP clients.
- `src\domain\` holds pure business and safety rules; `src\services\` combines those rules with database reads/writes; `src\db\` defines the Postgres schema and connection.
- `src\seed\` validates and sanitizes the restaurant/dish data before saving it. `data\intents.json` is for the eval suite; it is **not** the restaurant/menu dataset.
- `tests\unit\` tests isolated rules; `tests\integration\` tests service behavior against an in-process Postgres (PGlite).
- `docs\` explains requirements, verification and deployment. `ARCHITECTURE.md` has the request/data flow diagram.

### Configuration and database

- Set `DATABASE_URL` to a PostgreSQL connection string and `TOKEN_PEPPER` to a random secret of at least 16 characters. See `.env.example` for the template.
- Genie chat needs at least one of `GEMINI_API_KEY` or `GROQ_API_KEY`; configure both to enable provider fallback. The health endpoint and commerce tools do not call the language model.
- `.\setup.ps1` copies the restaurant, dish and intent datasets from `twiggy_genie_v1\` into `data\`.
- Apply the committed schema with `npm.cmd run db:migrate`, then load the dataset with `npm.cmd run seed`.

## Verify everything

[docs/VERIFY.md](docs/VERIFY.md) is a requirement-by-requirement checklist (every BRS ID) with exact commands and expected results: automated gates first, then manual checks for auth, commerce, MCP (in MCP Inspector), the agent (scripted conversations), guardrails (attacks to try), evals, engineering, and the interface.

## Test logins and tokens

**Easiest (what the graders use):** `POST /api/eval/token` creates a fresh, isolated user and returns a bearer token that also works for MCP.

```powershell
$BASE = "https://twiggy-genie-silk-five.vercel.app"
Invoke-RestMethod -Method Post -Uri "$BASE/api/eval/token" -ContentType "application/json" `
  -Body '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> { "token": "tg_..." }
```

`diet` is `veg | jain | eggetarian | nonveg`. In the web app, "Try as test user" does this for you. You can also sign up with email and password.

## Using the MCP server

Create a throwaway token with `POST /api/eval/token` (the web app's **Try it now** tab does this for you). Use the same token for local or deployed MCP checks; the app exposes the tools at `/mcp`.

**Claude Desktop / Cursor** (via the `mcp-remote` bridge), in the client's MCP config:

```json
{ "mcpServers": { "twiggy": {
  "command": "npx",
  "args": ["-y", "mcp-remote", "https://twiggy-genie-silk-five.vercel.app/mcp", "--header", "Authorization: Bearer tg_PASTE_TEST_TOKEN_HERE"]
} } }
```

For **Gemini CLI**, add this server to `~/.gemini/settings.json` (on Windows, `%USERPROFILE%\.gemini\settings.json`):

```json
{
  "mcpServers": {
    "twiggy": {
      "httpUrl": "https://twiggy-genie-silk-five.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer tg_PASTE_TEST_TOKEN_HERE"
      }
    }
  }
}
```

For local development, replace the URL with `http://localhost:3000/mcp` and keep `npm run dev` running. Restart the client after editing its config. In Gemini CLI, run `/mcp` and confirm `twiggy` lists the 8 tools. In Claude Desktop, check **Settings → Developer** for the connected server. Then ask either client to search for a vegetarian dish under ₹300 with no peanuts; verify it uses `search_restaurants`. Try a made-up confirmation id with `place_order`; it must be refused. MCP Inspector provides the same protocol check without configuring a chat client. These steps verify the MCP connection; they do not mean the model/provider inside that client is the app's Genie provider.

The root URL opens the **Make it yours** page for a new browser session. Existing sessions go straight to chat; choose **Switch user** to return to the profile screen. The favicon is generated from `src/app/icon.svg`.

| Tool | What it does |
|---|---|
| `search_restaurants` | Filters: city, cuisine, veg, price, rating, delivery ETA (prep + travel), spice, text. Only safe dishes. |
| `get_menu` | Whole menu, each dish `safe_for_you` with reasons. |
| `add_to_cart` | Add / set quantity (0 removes). One restaurant per cart. |
| `view_cart` | Items, totals, ETA, remembered constraints, warnings. |
| `preview_order` | Re-validates everything, returns a `confirmation_id`. |
| `place_order` | Needs that id. Above ₹2000 also needs `high_value_confirmed`. |
| `track_order` | Status through PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. |
| `cancel_order` | Only while PLACED or ACCEPTED. |

REST mirrors the same implementations: `/api/restaurants`, `/api/restaurants/:id/menu`, `/api/cart`, `/api/orders/preview`, `/api/orders`, `/api/orders/:id`, `/api/orders/:id/cancel`, `/api/orders/:id/events` (SSE), `/api/auth/*`, `/api/me`, `/api/eval/token`, `/api/health`.

### Test MCP with Postman

Import [`postman/Twiggy-Genie-MCP-Smoke.postman_collection.json`](postman/Twiggy-Genie-MCP-Smoke.postman_collection.json) into Postman. The collection defaults to the live app; to test locally, change its `baseUrl` variable to `http://localhost:3000`.

1. Select the collection and open **Run**. Run the requests in order; the first folder checks health and creates a test-user token.
2. The MCP folder checks that missing authorization is rejected, initializes the stateless MCP endpoint, checks the exact eight tools, and runs a safe search-to-order workflow.
3. Check the **Test Results** tab. The collection saves the test token and the dish, confirmation and order IDs as it goes. Its final request clears the saved tokens.
4. If you stop the run early, clear the `token` and `otherToken` collection variables yourself. Never commit or share a populated collection export.

The workflow creates isolated eval users and a simulated order. Use it against your local/test database if you do not want test records in the deployed database. For a live production check, the repository's `npm.cmd run smoke -- --base-url https://twiggy-genie-silk-five.vercel.app` script covers the same core MCP lifecycle.

To try a single MCP request manually, create a token with `POST {{baseUrl}}/api/eval/token`, then send `POST {{baseUrl}}/mcp` with `Authorization: Bearer <token>`, `Content-Type: application/json`, and this raw JSON body:

```json
{"jsonrpc":"2.0","id":1,"method":"tools/list"}
```

For a tool call, use `method: "tools/call"` and `params: {"name":"search_restaurants","arguments":{"veg_only":true,"limit":5}}`. The server is stateless: each request is a separate POST; no MCP session ID is needed.

## Feature status

| Requirement | Status |
|---|---|
| M1 Auth and profile (diet, allergens, budget, address, per-user isolation) | ✅ |
| M2 Commerce API (filters, ETA = prep + travel, lifecycle simulator, closed restaurants refused) | ✅ |
| M3 MCP server (8 tools, typed schemas, per-user auth, confirmation id enforced) | ✅ |
| M4 Genie agent (multi-turn edits, one clarifying question, preview then yes) | ✅ |
| M5 Guardrails in code (allergen, diet, > ₹2000 second confirm, injection) | ✅ |
| M6 Evaluation harness | Implemented; the high-value confirmation case passed a targeted 1/1 retest after a fix; the full configured evaluation remains to be run (see `eval/results.md`) |
| G1 Streaming + tool-call trace | ✅ (tool trace streams live; reply text arrives in chunks after each model step) |
| G3 Live order tracking pushed to chat | ✅ SSE |
| Bonus: Hinglish | ✅ extraction + replies + eval phrases |
| Bonus: Voice in and out | ✅ browser speech (Chrome) |
| Bonus: Time-of-day suggestions | ✅ meal-aware prompt + suggestion chip |

AI assistance and the verification evidence are documented in [docs/AI_USAGE_LOG.md](docs/AI_USAGE_LOG.md). Review it and personally confirm the author-only understanding/attestation items before submitting the form.

### Evaluation snapshot

| Run | Model / target | Success | Constraint violations | Avg. tool calls | p50 / p95 latency |
|---|---|---:|---:|---:|---:|
| Targeted high-value confirmation retest (intent 5) | Gemini 2.5 Flash / local app | 1/1 | 0 | 5 | 94.4s / 94.4s |

This is a targeted retest after the confirmation-flow fix, not the full configured evaluation or a production model test. See [eval/results.md](eval/results.md) for the run details.

## The interface

A "kitchen pass" design, not a template: paper-and-ink styling, the Indian veg / non-veg / egg dietary marks, every tool call shown as a stamped **kitchen ticket**, the order preview as a till **receipt** with one-tap answers, a running **tab** (cart) that remembers your stated limits as stickers, and a live **order tracker** where a scooter rides a route as the status advances (confetti when the order is placed). Animations respect the system "reduce motion" setting; on phones the cart becomes a slide-up drawer.

## Tests

- `tests/unit`: pure rules (allergens, diet, ETA, lifecycle, confirmation, sanitizer, search, cart rules, preview, MCP protocol, tool schemas, agent gate, LLM adapters, eval scoring), including an exhaustive check of **every dish × every diet × every allergen** against an independent oracle, and scripted conversations where a compromised model tries to place orders.
- `tests/integration`: the same rules against a real in-process Postgres (PGlite) seeded with the real dataset, including the parallel-`place_order` race.
- CI runs lint, typecheck, tests and a secret scan on every push.

## Production verification

The production deployment is [twiggy-genie-silk-five.vercel.app](https://twiggy-genie-silk-five.vercel.app/). Its smoke test passed all 16 checks on 2026-12-27, covering health/database connectivity, token creation, MCP authentication and tools, safe restaurant search, cart operations, order preview/placement, tracking and cancellation.

Run the smoke test against production with:

```powershell
npm.cmd run smoke -- --base-url https://twiggy-genie-silk-five.vercel.app
```

The smoke test creates test users and a simulated order in the target database. It does not test LLM-backed chat; test that separately in the web app with a configured model API key. The evaluation harness is available as `npm.cmd run eval -- --base-url https://twiggy-genie-silk-five.vercel.app`.

For deployment setup, see [docs/DEPLOY.md](docs/DEPLOY.md).

## Known limitations (honest list)

- Free-tier LLM rate limits can slow evals; Genie retries, then falls back to Groq if configured.
- Distance uses the city centre when a user has no coordinates; ETA = slowest dish prep + ceil(distance × 1.3 ÷ 25 km/h).
- `open_hours` is informational; the `is_open` flag decides whether ordering is allowed.
- The MCP server is stateless and answers with plain JSON (no server-initiated streams).
