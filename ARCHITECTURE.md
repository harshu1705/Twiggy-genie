# Architecture

## Overview

```
 Claude Desktop / Cursor / Inspector / grader ──Bearer──▶ POST /mcp ─┐
                                                                      │  JSON-RPC (stateless Streamable HTTP)
 Browser ─▶ Genie UI ─▶ POST /api/chat (SSE) ─▶ agent runtime ────────┤  in-process MCP client
            │  ▲ cart/order/SSE                    │ Gemini (fallback Groq, plain fetch)
            ▼  │                                   ▼
        REST /api/* ───────────────▶  TOOLS (one implementation of every rule)
                                        │
                                  services (SQL)  ◀── domain rules (pure, tested without a DB)
                                        │
                                  Neon Postgres (Drizzle, `pg` driver)
```

One Next.js app on Vercel. The REST endpoints and the MCP tools call **the same tool functions**, and Genie calls the MCP tools through the same JSON-RPC handler external assistants use, so there is exactly one place where each rule lives.

## Layers

| Layer | Where | Rule |
|---|---|---|
| Domain (pure) | `src/domain` | No database, no clock, no randomness hidden inside. Everything safety-related lives here. |
| Services | `src/services` | Load rows → call domain → write rows, in transactions with row locks. |
| Tools | `src/mcp` | Zod validation, JSON Schemas, error mapping. REST adapts these. |
| Agent | `src/agent` | LLM client, deterministic gate, constraint extraction, prompts, runtime loop. |
| Web | `src/app` | Routes and the UI. |

## Data model (Postgres)

`users`, `api_tokens` (HMAC of the token only), `cities` (centroids), `restaurants` (sanitized description + flag), `dishes`, `carts` (+ session constraints), `cart_items`, `order_confirmations`, `orders`, `order_items`, `order_events`, `rate_limits`. Money is whole rupees. Dish ids, not names, identify dishes (739 names repeat inside a restaurant).

## The confirmation protocol

1. `preview_order` re-validates the cart (diet, allergens, budget, restaurant open, order cap), computes the total, stores a row `{id, user, cart hash, total, expires +5 min}` and deletes the user's older unused ones.
2. `place_order(id)` runs in **one transaction**: lock the confirmation row → check it exists *for this user* → not used → not expired → cart hash unchanged → restaurant still open → above ₹2000 needs the explicit flag → re-run all guardrails → insert order → mark used → empty cart.
3. A foreign id and an unknown id give the *identical* error. A replay returns `CONFIRMATION_ALREADY_USED` with the existing order id and never creates a second order. Two parallel calls queue on the row lock; exactly one wins.

**Why the id lives in code:** a prompt-level "ask first" rule can be argued around, especially by injected text. A server-issued random id bound to user, cart and time cannot be produced by text.

## Genie's safety design

- The model never sees or supplies the confirmation id. Its `place_order` tool has no arguments; the runtime calls the real tool only if `gatePlaceOrder` allows it (a preview from an earlier turn, a clear "yes" by a strict detector, and for totals above ₹2000 a second yes on a later turn).
- Stated constraints ("under 300", "in 30 minutes", "no peanuts", also in Hinglish) are parsed by code and injected into every tool call; they only ever tighten.
- The preview and the "order placed" message are written by the app, so the user always sees the real numbers and an explicit yes/no question.
- State travels with the browser (untrusted, schema-validated). Forging it gains nothing: the server re-validates the confirmation on every `place_order`.

## Order simulator

Status is a pure function of time since placement (`statusAt`), so no background worker is needed on serverless. `track_order` computes it, then stores new `order_events` idempotently (unique on order + status). Stage length is configurable (`SIM_STAGE_SECONDS`).

## Trade-offs

| Decision | Why | Cost |
|---|---|---|
| Hand-rolled MCP over stateless HTTP | No SDK version risk on serverless; fully unit-testable | Must track spec changes myself; no server-initiated streams |
| Plain `fetch` LLM adapters | Nothing to break between SDK versions; easy fallback | Text arrives in chunks per model step, not per token |
| `pg` over an HTTP driver | Real transactions and row locks for `place_order` | One pooled connection per serverless instance |
| City-centre location | Eval profiles carry only a city | ETAs are approximate |
| Strict regex "yes" detector | Boring and safe | May ask "yes/no?" for unusual phrasings |
| Free-tier LLM | Costs nothing | Rate limits; mitigated by retry + Groq fallback |
