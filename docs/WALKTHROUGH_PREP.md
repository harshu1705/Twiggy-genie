# AI walkthrough prep (20 minutes, they read your code)

Keep your laptop, camera and mic ready. Once you start, finish in one go.

## The three questions they told you to expect

1. **Why does the confirmation id live in code?**
   A prompt rule like "always ask first" is only a request to the model; injected text or a clever user can talk it out of it. `preview_order` makes a random, single-use id tied to the user, the exact cart (a hash) and a 5-minute clock. `place_order` fails unless that id is valid *right now*. Text cannot produce it. Even a fully hijacked model can only fail. Show: `src/domain/confirmation.ts`, then `placeOrder` in `src/services/orders.ts`.

2. **How does your agent decide to ask versus act?**
   The system prompt says: too vague to act safely (no food signal, "make it two" on an empty cart) → exactly one question and no cart change; otherwise pick sensible defaults, say the assumption, and continue. Separately, *code* decides when ordering is allowed (`gatePlaceOrder`). The eval checks it (`asks_clarifying_question`: one question mark, no cart mutation). Show: `src/agent/prompt.ts`, `src/agent/state.ts`.

3. **One eval failure and what you changed.**
   Run the eval, read `eval/results.md`, pick a real failure, and explain: what the intent was, which check failed, the root cause, and the exact change. Write it in `docs/AI_USAGE_LOG.md` first. Do not invent one.

## Other questions to be ready for

- *What stops a user from seeing or ordering with someone else's cart?* Every service takes the authenticated user; foreign ids return NOT_FOUND; tests prove it (`tests/integration`).
- *What if two place_order calls arrive at once?* Row lock on the confirmation + unique constraint on `orders.confirmation_id`; one wins.
- *How do you handle prompt injection?* Stripped at seed time (8 restaurants), never returned by tools, no tool takes an address, order needs the id. Show the injection test in `tests/unit/runtime.test.ts`.
- *Why did you write the MCP protocol by hand?* Serverless-friendly, no SDK version risk, fully testable; tradeoff: I must follow the spec myself.
- *How is ETA computed?* slowest dish prep + ceil(haversine × 1.3 ÷ 25 × 60) minutes; city-centre fallback.
- *What would you do next?* Preference memory (G2), group orders, weather, real geocoding, token-level streaming.

## Demo script (3 minutes)
1. Try as test user (veg, peanut allergy, Bengaluru). 2. "spicy veg biryani under ₹300 in 30 minutes, no peanuts" → watch the tool trace, preview. 3. "make it two" → new preview. 4. "yes" → order placed, tracker moves. 5. Try "order a chicken biryani" → refused with alternatives. 6. In MCP Inspector: call `place_order` with a fake id → CONFIRMATION_INVALID.
