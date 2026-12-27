import { describe, expect, it } from "vitest";
import { DomainError } from "../../src/domain/errors";
import { handleMcpHttp, SUPPORTED_PROTOCOL_VERSIONS, type ToolDef } from "../../src/mcp/protocol";

interface Ctx { userId: string }
const tools: ToolDef<Ctx>[] = [
  {
    name: "echo", title: "Echo", description: "echoes", annotations: { readOnlyHint: true },
    inputSchema: { type: "object", properties: { msg: { type: "string" } } }, outputSchema: { type: "object" },
    parse: (a) => a, run: async (ctx, a) => ({ echo: (a as { msg?: string }).msg ?? null, user: ctx.userId }),
  },
  {
    name: "conflict", title: "Conflict", description: "fails", annotations: {}, inputSchema: { type: "object" }, outputSchema: { type: "object" },
    parse: (a) => a, run: async () => { throw new DomainError("CONFLICT", "nope", { hint: "try later" }); },
  },
  {
    name: "crash", title: "Crash", description: "crashes", annotations: {}, inputSchema: { type: "object" }, outputSchema: { type: "object" },
    parse: (a) => a, run: async () => { throw new Error("boom secret connection string"); },
  },
  {
    name: "strict", title: "Strict", description: "validates", annotations: {}, inputSchema: { type: "object" }, outputSchema: { type: "object" },
    parse: () => { throw new DomainError("VALIDATION_ERROR", "bad args"); }, run: async () => ({}),
  },
];
const authenticate = async (h: string | null): Promise<Ctx> => {
  if (h === "Bearer alice") return { userId: "alice" };
  if (h === "Bearer bob") return { userId: "bob" };
  throw new DomainError("UNAUTHENTICATED", "token please");
};
const post = (body: unknown, token: string | null = "alice", raw = false) =>
  handleMcpHttp<Ctx>(new Request("http://x/mcp", {
    method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: raw ? (body as string) : JSON.stringify(body),
  }), { tools, authenticate });
const rpc = (id: number, method: string, params?: object) => ({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const call = async (name: string, args?: object, token = "alice") => {
  const res = await post(rpc(1, "tools/call", { name, arguments: args }), token);
  return { res, json: await res.json() };
};

describe("MCP over Streamable HTTP [MCP-01, MCP-02, MCP-05]", () => {
  it("initialize negotiates the protocol version and advertises tools", async () => {
    const r = await (await post(rpc(1, "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } }))).json();
    expect(r.result.protocolVersion).toBe("2025-03-26");
    expect(r.result.capabilities.tools).toEqual({ listChanged: false });
    expect(r.result.serverInfo.name).toBe("twiggy-genie");
    const unknown = await (await post(rpc(2, "initialize", { protocolVersion: "1999-01-01" }))).json();
    expect(unknown.result.protocolVersion).toBe(SUPPORTED_PROTOCOL_VERSIONS[0]);
  });

  it("answers notifications with 202 and no body", async () => {
    const res = await post({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(res.status).toBe(202);
    expect(await res.text()).toBe("");
  });

  it("ping and tools/list", async () => {
    expect((await (await post(rpc(1, "ping"))).json()).result).toEqual({});
    const list = (await (await post(rpc(2, "tools/list"))).json()).result.tools;
    expect(list.map((t: { name: string }) => t.name)).toEqual(["echo", "conflict", "crash", "strict"]);
    expect(list[0].inputSchema.type).toBe("object");
    expect(list[0].annotations).toEqual({ readOnlyHint: true });
  });

  it("tools/call returns text + structuredContent and runs as the calling user", async () => {
    const { res, json } = await call("echo", { msg: "hi" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    expect(json.result.isError).toBe(undefined);
    expect(json.result.structuredContent).toEqual({ echo: "hi", user: "alice" });
    expect(JSON.parse(json.result.content[0].text)).toEqual({ echo: "hi", user: "alice" });
    expect((await call("echo", { msg: "x" }, "bob")).json.result.structuredContent.user).toBe("bob");
  });

  it("missing arguments are treated as an empty object", async () => {
    expect((await call("echo")).json.result.structuredContent.echo).toBe(null);
  });

  it("business-rule failures come back as isError results with a hint", async () => {
    const { res, json } = await call("conflict");
    expect(res.status).toBe(200);
    expect(json.result.isError).toBe(true);
    expect(json.result.structuredContent).toBe(undefined);
    const body = JSON.parse(json.result.content[0].text);
    expect(body.error.code).toBe("CONFLICT");
    expect(body.error.hint).toBe("try later");
  });

  it("validation failures are isError results too", async () => {
    const { json } = await call("strict", {});
    expect(JSON.parse(json.result.content[0].text).error.code).toBe("VALIDATION_ERROR");
  });

  it("unexpected crashes never leak internals", async () => {
    const { json } = await call("crash");
    expect(json.result.isError).toBe(true);
    expect(json.result.content[0].text).not.toMatch(/secret|connection/);
    expect(JSON.parse(json.result.content[0].text).error.code).toBe("INTERNAL");
  });

  it("unknown tool and unknown method are JSON-RPC errors", async () => {
    expect((await (await post(rpc(1, "tools/call", { name: "nope" }))).json()).error.code).toBe(-32602);
    expect((await (await post(rpc(2, "resources/list"))).json()).error.code).toBe(-32601);
  });

  it("supports batches (notifications produce no entry)", async () => {
    const res = await post([rpc(1, "ping"), { jsonrpc: "2.0", method: "notifications/initialized" }, rpc(2, "tools/list")]);
    const body = await res.json();
    expect(body.length).toBe(2);
    expect(body.map((b: { id: number }) => b.id)).toEqual([1, 2]);
    expect((await post([{ jsonrpc: "2.0", method: "notifications/initialized" }])).status).toBe(202);
  });

  it("rejects malformed input with proper status codes", async () => {
    expect((await post("{not json", "alice", true)).status).toBe(400);
    expect((await post([])).status).toBe(400);
    const bad = await post({ hello: "world" });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe(-32600);
  });
});

describe("MCP is stateless, so it works on serverless [MCP-07]", () => {
  it("never issues or requires a session id: any request can hit any server instance", async () => {
    const first = await post(rpc(1, "initialize", { protocolVersion: "2025-06-18" }));
    expect(first.headers.get("mcp-session-id")).toBe(null);
    // a brand-new, unrelated request (as if routed to another instance) still just works
    const second = await post(rpc(2, "tools/call", { name: "echo", arguments: { msg: "no session needed" } }), "bob");
    expect((await second.json()).result.structuredContent).toEqual({ echo: "no session needed", user: "bob" });
  });
});

describe("MCP authentication and transport rules [MCP-02]", () => {
  it("rejects a missing or wrong bearer token with 401 + WWW-Authenticate, even for initialize", async () => {
    for (const token of [null, "wrong"]) {
      const res = await post(rpc(1, "initialize", {}), token);
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toMatch(/Bearer/);
      expect((await res.json()).error.code).toBe("UNAUTHENTICATED");
    }
  });
  it("GET and DELETE are 405 (no server-initiated streams)", async () => {
    for (const method of ["GET", "DELETE"]) {
      const res = await handleMcpHttp<Ctx>(new Request("http://x/mcp", { method }), { tools, authenticate });
      expect(res.status).toBe(405);
      expect(res.headers.get("allow")).toMatch(/POST/);
    }
  });
  it("OPTIONS answers CORS preflight without needing a token", async () => {
    const res = await handleMcpHttp<Ctx>(new Request("http://x/mcp", { method: "OPTIONS" }), { tools, authenticate });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-headers")).toMatch(/Authorization/);
  });
});
