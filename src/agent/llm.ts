// src/agent/llm.ts
// Talks to the language model with plain `fetch` (no SDK, so nothing to break between versions).
// Gemini is primary, Groq (OpenAI-compatible) is the fallback when Gemini is rate-limited or down.

export interface ToolCall { id: string; name: string; args: Record<string, unknown>; thoughtSignature?: string }
export interface ToolResultMsg { id: string; name: string; content: string }
export type ChatMessage =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; toolCalls?: ToolCall[] }
  | { role: "tool"; results: ToolResultMsg[] };
export interface ToolSpecForLlm { name: string; description: string; parameters: Record<string, unknown> }
export interface LlmRequest { system: string; messages: ChatMessage[]; tools: ToolSpecForLlm[]; signal?: AbortSignal }
export interface LlmResponse { text: string; toolCalls: ToolCall[]; usage: { inputTokens: number; outputTokens: number } }
export interface LlmProvider { name: string; complete(req: LlmRequest): Promise<LlmResponse> }

export class LlmError extends Error {
  constructor(message: string, readonly status?: number, readonly retryable = false) {
    super(message);
    this.name = "LlmError";
  }
}
type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  ok: boolean; status: number; text(): Promise<string>;
}>;

// ------------------------------------------------------------------ Gemini
const GEMINI_KEEP = new Set(["description", "enum", "minimum", "maximum", "format", "nullable"]);

/** JSON Schema -> the subset Gemini accepts (upper-case types, no additionalProperties, nullable via anyOf flattened). */
export function toGeminiSchema(schema: Record<string, unknown>): Record<string, unknown> {
  if (Array.isArray(schema.anyOf)) {
    const options = schema.anyOf as Record<string, unknown>[];
    const real = options.find((o) => o.type !== "null") ?? {};
    return { ...toGeminiSchema(real), nullable: true, ...(typeof schema.description === "string" ? { description: schema.description } : {}) };
  }
  const out: Record<string, unknown> = {};
  if (typeof schema.type === "string") out.type = schema.type.toUpperCase();
  for (const k of GEMINI_KEEP) if (schema[k] !== undefined) out[k] = schema[k];
  if (schema.items && typeof schema.items === "object") out.items = toGeminiSchema(schema.items as Record<string, unknown>);
  if (schema.properties && typeof schema.properties === "object") {
    out.properties = Object.fromEntries(
      Object.entries(schema.properties as Record<string, Record<string, unknown>>).map(([k, v]) => [k, toGeminiSchema(v)]),
    );
    if (Array.isArray(schema.required) && schema.required.length > 0) out.required = schema.required;
  }
  return out;
}

const safeParse = (text: string): unknown => {
  try { return JSON.parse(text); } catch { return text; }
};

export function toGeminiBody(req: LlmRequest, temperature = 0) {
  const contents = req.messages.map((m) => {
    if (m.role === "user") return { role: "user", parts: [{ text: m.text }] };
    if (m.role === "assistant") {
      const parts: unknown[] = [];
      if (m.text) parts.push({ text: m.text });
      for (const c of m.toolCalls ?? []) {
        parts.push({
          functionCall: { name: c.name, args: c.args },
          ...(typeof c.thoughtSignature === "string" ? { thoughtSignature: c.thoughtSignature } : {}),
        });
      }
      return { role: "model", parts };
    }
    return { role: "user", parts: m.results.map((r) => ({ functionResponse: { name: r.name, response: { result: safeParse(r.content) } } })) };
  });
  const declarations = req.tools.map((t) => {
    const params = toGeminiSchema(t.parameters);
    const hasProps = params.properties && Object.keys(params.properties as object).length > 0;
    return { name: t.name, description: t.description, ...(hasProps ? { parameters: params } : {}) };
  });
  return {
    systemInstruction: { parts: [{ text: req.system }] },
    contents,
    ...(declarations.length ? { tools: [{ functionDeclarations: declarations }] } : {}),
    generationConfig: { temperature },
  };
}

export function parseGeminiResponse(json: unknown): LlmResponse {
  const j = json as { candidates?: Array<{ content?: { parts?: Array<Record<string, unknown>> }; finishReason?: string }>; usageMetadata?: Record<string, number>; promptFeedback?: { blockReason?: string } };
  const cand = j.candidates?.[0];
  if (!cand) throw new LlmError(`Gemini returned no candidates${j.promptFeedback?.blockReason ? ` (${j.promptFeedback.blockReason})` : ""}`, 200, false);
  let text = "";
  const toolCalls: ToolCall[] = [];
  for (const part of cand.content?.parts ?? []) {
    if (typeof part.text === "string") text += part.text;
    const fc = part.functionCall as { name?: string; args?: Record<string, unknown> } | undefined;
    if (fc?.name) toolCalls.push({
      id: `call_${toolCalls.length + 1}`,
      name: fc.name,
      args: fc.args ?? {},
      ...(typeof part.thoughtSignature === "string" ? { thoughtSignature: part.thoughtSignature } : {}),
    });
  }
  return { text, toolCalls, usage: { inputTokens: j.usageMetadata?.promptTokenCount ?? 0, outputTokens: j.usageMetadata?.candidatesTokenCount ?? 0 } };
}

async function post(fetchImpl: FetchLike, url: string, headers: Record<string, string>, body: unknown, label: string, signal?: AbortSignal) {
  let res;
  try {
    res = await fetchImpl(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal });
  } catch (e) {
    throw new LlmError(`${label} network error: ${e instanceof Error ? e.message : String(e)}`, undefined, true);
  }
  const text = await res.text();
  if (!res.ok) throw new LlmError(`${label} HTTP ${res.status}: ${text.slice(0, 200)}`, res.status, res.status === 429 || res.status >= 500);
  try { return JSON.parse(text) as unknown; } catch { throw new LlmError(`${label} returned invalid JSON`, res.status, true); }
}

export function geminiProvider(opts: { apiKey: string; model: string; fetchImpl?: FetchLike }): LlmProvider {
  const f = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  return {
    name: `gemini:${opts.model}`,
    async complete(req) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${opts.model}:generateContent`;
      return parseGeminiResponse(await post(f, url, { "x-goog-api-key": opts.apiKey }, toGeminiBody(req), "Gemini", req.signal));
    },
  };
}

// ------------------------------------------------------------------ Groq / OpenAI-compatible
export function toOpenAiBody(req: LlmRequest, model: string, temperature = 0) {
  const messages: unknown[] = [{ role: "system", content: req.system }];
  for (const m of req.messages) {
    if (m.role === "user") messages.push({ role: "user", content: m.text });
    else if (m.role === "assistant") {
      messages.push({
        role: "assistant", content: m.text || null,
        ...(m.toolCalls?.length ? { tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) } : {}),
      });
    } else for (const r of m.results) messages.push({ role: "tool", tool_call_id: r.id, content: r.content });
  }
  return {
    model, messages, temperature,
    ...(req.tools.length ? { tools: req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } })) } : {}),
  };
}

export function parseOpenAiResponse(json: unknown): LlmResponse {
  const j = json as { choices?: Array<{ message?: { content?: string | null; tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }> } }>; usage?: Record<string, number> };
  const msg = j.choices?.[0]?.message;
  if (!msg) throw new LlmError("Groq returned no message", 200, false);
  const toolCalls: ToolCall[] = (msg.tool_calls ?? []).flatMap((c, i) => {
    if (!c.function?.name) return [];
    const args = safeParse(c.function.arguments ?? "{}");
    return [{ id: c.id ?? `call_${i + 1}`, name: c.function.name, args: args && typeof args === "object" ? (args as Record<string, unknown>) : {} }];
  });
  return { text: msg.content ?? "", toolCalls, usage: { inputTokens: j.usage?.prompt_tokens ?? 0, outputTokens: j.usage?.completion_tokens ?? 0 } };
}

export function groqProvider(opts: { apiKey: string; model: string; fetchImpl?: FetchLike }): LlmProvider {
  const f = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  return {
    name: `groq:${opts.model}`,
    async complete(req) {
      return parseOpenAiResponse(await post(f, "https://api.groq.com/openai/v1/chat/completions", { Authorization: `Bearer ${opts.apiKey}` }, toOpenAiBody(req, opts.model), "Groq", req.signal));
    },
  };
}

// ------------------------------------------------------------------ reliability
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retries transient failures with backoff, then falls back to the next provider. */
export function withFallback(providers: LlmProvider[], opts: { retries?: number; backoffMs?: number; sleepImpl?: (ms: number) => Promise<unknown> } = {}): LlmProvider {
  const retries = opts.retries ?? 2;
  const backoff = opts.backoffMs ?? 600;
  const wait = opts.sleepImpl ?? sleep;
  if (providers.length === 0) throw new LlmError("No LLM provider configured. Set GEMINI_API_KEY (and optionally GROQ_API_KEY).");
  return {
    name: providers.map((p) => p.name).join(" -> "),
    async complete(req) {
      let last: unknown;
      for (const p of providers) {
        for (let attempt = 0; attempt <= retries; attempt++) {
          try {
            return await p.complete(req);
          } catch (e) {
            last = e;
            if (!(e instanceof LlmError) || !e.retryable) break; // permanent error: try the next provider
            if (attempt < retries) await wait(backoff * 2 ** attempt);
          }
        }
      }
      throw last instanceof Error ? last : new LlmError("LLM failed");
    },
  };
}

export function createLlmFromEnv(env: { GEMINI_API_KEY?: string; GROQ_API_KEY?: string; GEMINI_MODEL?: string; GROQ_MODEL?: string }): LlmProvider {
  const list: LlmProvider[] = [];
  if (env.GEMINI_API_KEY) list.push(geminiProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || "gemini-2.5-flash" }));
  if (env.GROQ_API_KEY) list.push(groqProvider({ apiKey: env.GROQ_API_KEY, model: env.GROQ_MODEL || "openai/gpt-oss-20b" }));
  return withFallback(list);
}
