import { describe, expect, it } from "vitest";
import { parseSse, readSse } from "../../src/lib/sse";

describe("parseSse", () => {
  it("parses complete events and keeps the unfinished tail", () => {
    const r = parseSse('data: {"a":1}\n\ndata: {"b":2}\n\ndata: {"c":');
    expect(r.events).toEqual([{ a: 1 }, { b: 2 }]);
    expect(r.rest).toBe('data: {"c":');
  });
  it("ignores comments, blank and malformed events", () => {
    expect(parseSse(': ping\n\ndata: not json\n\ndata: {"ok":true}\n\n').events).toEqual([{ ok: true }]);
  });
  it("readSse reassembles events split across network chunks", async () => {
    const enc = new TextEncoder();
    const chunks = ['data: {"type":"te', 'xt","delta":"Hi"}\n', '\ndata: {"type":"done"}\n\n'];
    const body = new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(enc.encode(x))); c.close(); } });
    const got: unknown[] = [];
    await readSse(new Response(body), (e) => got.push(e));
    expect(got).toEqual([{ type: "text", delta: "Hi" }, { type: "done" }]);
  });
});
