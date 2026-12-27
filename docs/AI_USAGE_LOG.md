# AI usage log

Rule from the brief: *you must understand every line you ship.* This log is honest about who did what.
**Fill in the last column yourself** after you have read and can explain each part.

| Area | AI assistance (Claude, Anthropic) | Verification done | I can explain it (tick when true) |
|---|---|---|---|
| Requirements (BRS) and design (TDD) | Drafted from the brief and from inspecting the dataset | Checked against the brief line by line | ☐ |
| Pure domain rules: allergens, diet matrix, safety, ETA, lifecycle, cart, confirmation, sanitizer | Drafted code + tests | Unit tests; deliberate-bug (mutation) checks; exhaustive oracle test on all 3,000 dishes | ☐ |
| Database schema, seed, auth, tokens | Drafted | Unit tests for the pure parts; integration tests on PGlite | ☐ |
| Commerce services, orders, transactions | Drafted | Integration tests (race, expiry, replay, isolation) | ☐ |
| MCP protocol + tools | Drafted a hand-written Streamable HTTP server | Protocol tests; checked in MCP Inspector (author) | ☐ |
| Genie agent: gate, extraction, runtime, LLM adapters | Drafted | Scripted-conversation tests incl. a compromised model | ☐ |
| Web UI (design system, components, animations) | Drafted | Type-checked; manual testing in browser (author) | ☐ |
| Verification guide + requirement traceability | Drafted | `npm run trace` run; manual checks done by author | ☐ |
| Eval harness | Drafted | Scoring unit tests; run against live app (author) | ☐ |
| Docs | Drafted | Read through (author) | ☐ |

## What I changed or decided myself
- _(write here: e.g. choices of stack, the assumptions I accepted or changed, bugs I found and fixed, prompts I tuned after eval failures)_

## Eval failures and fixes (also useful for the walkthrough)
| Intent | What failed | Root cause | What I changed |
|---|---|---|---|
| _(fill in from eval/results.md)_ | | | |
