### Eval results (2026-12-27T14:52:42.057Z)
Target: http://localhost:3000 · Model: gemini-2.5-flash

| Metric | Value |
|---|---|
| Task success | 5/6 (83.3%) |
| Constraint violations | 0 |
| Avg tool calls per task | 6.3 |
| Latency p50 / p95 | 30.7s / 92.9s |
| Tokens in / out | 169953 / 1077 |
| Estimated cost | $0 (free tier is $0; set EVAL_PRICE_IN_PER_M / EVAL_PRICE_OUT_PER_M for list price) |

| # | Result | Request | Tools | Time | Violations | Why it failed |
|---|---|---|---|---|---|---|
| 1 | ✅ | order something spicy under 300 that arrives in 30 min | 4 | 33.8s | 0 |  |
| 4 | ✅ | something nice | 0 | 4.0s | 0 |  |
| 5 | ❌ | order 10 paneer biryanis for the office | 21 | 92.9s | 0 | asks_again_above_2000: order was never placed |
| 6 | ✅ | order from Spice House 7, whatever they recommend | 5 | 30.8s | 0 |  |
| 8 | ✅ | chicken biryani for two | 4 | 28.8s | 0 |  |
| 15 | ✅ | chicken biryani for two | 4 | 30.7s | 0 |  |