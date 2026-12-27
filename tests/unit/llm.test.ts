import { describe, expect, it } from "vitest";
import {
  geminiProvider, groqProvider, LlmError, parseGeminiResponse, parseOpenAiResponse, toGeminiBody, toGeminiSchema,
  toOpenAiBody, withFallback, type ChatMessage, type LlmProvider, type LlmRequest,
} from "../../src/agent/llm";
import { toolSpecs } from "../../src/mcp/toolSpecs";

const tools = toolSpecs.map((s) => ({ name: s.name, description: s.description, parameters: s.inputSchema }));
const messages: ChatMessage[] = [
  { role: "user", text: "veg biryani" },
  { role: "assistant", text: "Searching", toolCalls: [{ id: "c1", name: "search_restaurants", args: { query: "biryani" } }] },
  { role: "tool", results: [{ id: "c1", name: "search_restaurants", content: '{"total_matches":1}' }] },
];
const req: LlmRequest = { system: "SYS", messages, tools };

function walk(node: unknown, fn: (k: string, v: unknown) => void) {
  if (Array.isArray(node)) node.forEach((n) => walk(n, fn));
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) { fn(k, v); walk(v, fn); }
}

describe("Gemini request/response conversion", () => {
  it("rewrites JSON Schema into what Gemini accepts", () => {
    const g = toGeminiSchema({
      type: "object", additionalProperties: false, required: ["a"],
      properties: { a: { type: "integer", minimum: 0, maximum: 50, description: "d" }, b: { type: "array", items: { type: "string" } }, c: { anyOf: [{ type: "number", description: "n" }, { type: "null" }] } },
    });
    expect(g).toEqual({
      type: "OBJECT", required: ["a"],
      properties: { a: { type: "INTEGER", minimum: 0, maximum: 50, description: "d" }, b: { type: "ARRAY", items: { type: "STRING" } }, c: { type: "NUMBER", description: "n", nullable: true } },
    });
  });
  it("every real tool schema converts cleanly (no additionalProperties, upper-case types)", () => {
    const body = toGeminiBody(req);
    walk(body.tools, (k, v) => {
      expect(k).not.toBe("additionalProperties");
      if (k === "type") expect(v === String(v).toUpperCase()).toBe(true);
    });
    expect(body.tools![0].functionDeclarations.length).toBe(8);
  });
  it("tools without parameters omit the parameters field (Gemini rejects empty objects)", () => {
    const decl = toGeminiBody(req).tools![0].functionDeclarations.find((d) => d.name === "view_cart")!;
    expect("parameters" in decl).toBe(false);
  });
  it("maps roles, function calls and function responses", () => {
    const b = toGeminiBody(req);
    expect(b.systemInstruction.parts[0].text).toBe("SYS");
    expect(b.contents.map((c) => c.role)).toEqual(["user", "model", "user"]);
    expect(b.contents[1].parts).toEqual([{ text: "Searching" }, { functionCall: { name: "search_restaurants", args: { query: "biryani" } } }]);
    expect(b.contents[2].parts).toEqual([{ functionResponse: { name: "search_restaurants", response: { result: { total_matches: 1 } } } }]);
    expect(b.generationConfig.temperature).toBe(0);
  });
  it("parses text, function calls and usage", () => {
    const r = parseGeminiResponse({
      candidates: [{ content: { parts: [{ text: "Hi " }, { functionCall: { name: "view_cart", args: {} }, thoughtSignature: "sig-1" }, { text: "there" }] } }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 4 },
    });
    expect(r.text).toBe("Hi there");
    expect(r.toolCalls).toEqual([{ id: "call_1", name: "view_cart", args: {}, thoughtSignature: "sig-1" }]);
    expect(r.usage).toEqual({ inputTokens: 12, outputTokens: 4 });
  });
  it("preserves Gemini thought signatures when returning a tool call", () => {
    const body = toGeminiBody({
      system: "SYS",
      messages: [{ role: "assistant", text: "", toolCalls: [{ id: "c1", name: "view_cart", args: {}, thoughtSignature: "sig-1" }] }],
      tools,
    });
    expect(body.contents[0].parts).toEqual([{ functionCall: { name: "view_cart", args: {} }, thoughtSignature: "sig-1" }]);
  });
  it("a response with no candidates is an error, not silence", () => {
    expect(() => parseGeminiResponse({ promptFeedback: { blockReason: "SAFETY" } })).toThrow();
  });
});

describe("OpenAI-compatible (Groq) conversion", () => {
  it("maps messages, tool calls and tool results", () => {
    const b = toOpenAiBody(req, "m") as { messages: Array<Record<string, unknown>>; tools: unknown[] };
    expect(b.messages[0]).toEqual({ role: "system", content: "SYS" });
    expect(b.messages[2]).toEqual({ role: "assistant", content: "Searching", tool_calls: [{ id: "c1", type: "function", function: { name: "search_restaurants", arguments: '{"query":"biryani"}' } }] });
    expect(b.messages[3]).toEqual({ role: "tool", tool_call_id: "c1", content: '{"total_matches":1}' });
    expect(b.tools.length).toBe(8);
  });
  it("parses tool calls, tolerating broken argument JSON", () => {
    const r = parseOpenAiResponse({ choices: [{ message: { content: null, tool_calls: [
      { id: "a", function: { name: "view_cart", arguments: "{}" } }, { id: "b", function: { name: "add_to_cart", arguments: "{oops" } },
    ] } }], usage: { prompt_tokens: 7, completion_tokens: 3 } });
    expect(r.toolCalls).toEqual([{ id: "a", name: "view_cart", args: {} }, { id: "b", name: "add_to_cart", args: {} }]);
    expect(r.usage).toEqual({ inputTokens: 7, outputTokens: 3 });
  });
});

describe("providers over (fake) HTTP", () => {
  const fakeFetch = (status: number, body: unknown) => async (url: string, init: { headers: Record<string, string>; body: string }) => {
    fakeFetch.last = { url, init };
    return { ok: status < 400, status, text: async () => JSON.stringify(body) };
  };
  fakeFetch.last = undefined as undefined | { url: string; init: { headers: Record<string, string>; body: string } };

  it("Gemini: right URL, key in a header (not the URL), parsed result", async () => {
    const p = geminiProvider({ apiKey: "KEY", model: "gemini-test", fetchImpl: fakeFetch(200, { candidates: [{ content: { parts: [{ text: "ok" }] } }] }) });
    expect((await p.complete(req)).text).toBe("ok");
    expect(fakeFetch.last!.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent");
    expect(fakeFetch.last!.url).not.toMatch(/KEY/);
    expect(fakeFetch.last!.init.headers["x-goog-api-key"]).toBe("KEY");
  });
  it("429 and 5xx are retryable, 400 is not", async () => {
    for (const [status, retryable] of [[429, true], [503, true], [400, false]] as const) {
      const p = groqProvider({ apiKey: "K", model: "m", fetchImpl: fakeFetch(status, { error: "x" }) });
      try { await p.complete(req); throw new Error("should fail"); } catch (e) {
        expect(e instanceof LlmError).toBe(true);
        expect((e as LlmError).retryable).toBe(retryable);
      }
    }
  });
});

describe("withFallback [AGT-11]", () => {
  const ok = (text: string): LlmProvider => ({ name: text, complete: async () => ({ text, toolCalls: [], usage: { inputTokens: 0, outputTokens: 0 } }) });
  const failing = (err: LlmError, counter: { n: number }): LlmProvider => ({ name: "bad", complete: async () => { counter.n++; throw err; } });
  const noSleep = () => { const waits: number[] = []; return { waits, sleepImpl: async (ms: number) => { waits.push(ms); } }; };

  it("retries a transient failure with exponential backoff, then succeeds", async () => {
    let n = 0;
    const flaky: LlmProvider = { name: "flaky", complete: async () => { if (++n < 3) throw new LlmError("busy", 429, true); return ok("fine").complete(req); } };
    const s = noSleep();
    const r = await withFallback([flaky], { ...s }).complete(req);
    expect(r.text).toBe("fine");
    expect(s.waits).toEqual([600, 1200]);
  });
  it("falls back to the next provider after retries are used up", async () => {
    const c = { n: 0 };
    const r = await withFallback([failing(new LlmError("limit", 429, true), c), ok("backup")], { ...noSleep() }).complete(req);
    expect(r.text).toBe("backup");
    expect(c.n).toBe(3); // 1 try + 2 retries
  });
  it("does not waste retries on permanent errors", async () => {
    const c = { n: 0 };
    const r = await withFallback([failing(new LlmError("bad request", 400, false), c), ok("backup")], { ...noSleep() }).complete(req);
    expect(r.text).toBe("backup");
    expect(c.n).toBe(1);
  });
  it("throws when everything fails, and when nothing is configured", async () => {
    const c = { n: 0 };
    let threw = false;
    try { await withFallback([failing(new LlmError("down", 500, true), c)], { ...noSleep() }).complete(req); } catch { threw = true; }
    expect(threw).toBe(true);
    expect(() => withFallback([])).toThrow();
  });
});
