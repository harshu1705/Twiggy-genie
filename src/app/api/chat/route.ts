// POST /api/chat : one turn of the Genie agent, streamed as Server-Sent Events.
import { createLlmFromEnv } from "@/agent/llm";
import { inProcessMcp } from "@/agent/mcpClient";
import { runTurn, type AgentEvent } from "@/agent/runtime";
import { chatRequestSchema, parseState } from "@/agent/stateSchema";
import { parseOrThrow } from "@/domain/validation";
import { authDeps, clientIp, commerceDeps, readJson, route } from "@/lib/http";
import { env } from "@/lib/env";
import { enforceRateLimit } from "@/lib/rateLimit";
import { mcpTools, type McpContext } from "@/mcp/tools";
import { authenticate } from "@/services/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = route(async (req) => {
  const deps = authDeps();
  const user = await authenticate(deps, req.headers.get("authorization"));
  await enforceRateLimit(deps.db, `chat:${user.id}`, 30, 60);
  await enforceRateLimit(deps.db, `chat-ip:${clientIp(req)}`, 120, 60);
  const body = parseOrThrow(chatRequestSchema, await readJson(req));

  const e = env();
  const llm = createLlmFromEnv({ GEMINI_API_KEY: e.GEMINI_API_KEY, GROQ_API_KEY: e.GROQ_API_KEY, GEMINI_MODEL: e.GEMINI_MODEL, GROQ_MODEL: e.GROQ_MODEL });
  const ctx: McpContext = { user, deps: commerceDeps() };
  const mcp = inProcessMcp(ctx, mcpTools);
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (ev: AgentEvent) => controller.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));
      try {
        await runTurn({
          llm, mcp, emit: send, state: parseState(body.state), history: body.messages.slice(-20),
          user: { diet: user.diet, allergens: user.allergens, defaultBudget: user.defaultBudget, city: user.city, address: user.address },
        });
      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message.slice(0, 200) : "Something went wrong." });
        send({ type: "done", usage: { inputTokens: 0, outputTokens: 0 } });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", Connection: "keep-alive" } });
});
