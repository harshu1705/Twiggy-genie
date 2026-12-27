// src/agent/mcpClient.ts
// Genie is an MCP *client* of our own server: every tool call goes through the same JSON-RPC
// handler that external assistants use (tools/list, tools/call), so there is one set of rules.

import { handleMessage, type ToolCallResult, type ToolDef } from "@/mcp/protocol";
import type { ToolSpecForLlm } from "./llm";

export interface McpOutcome { isError: boolean; data: unknown }
export interface McpLike {
  listTools(): Promise<ToolSpecForLlm[]>;
  callTool(name: string, args: Record<string, unknown>): Promise<McpOutcome>;
}

export function inProcessMcp<Ctx>(ctx: Ctx, tools: readonly ToolDef<Ctx>[]): McpLike {
  let id = 0;
  const rpc = async (method: string, params?: object) => {
    const res = (await handleMessage({ jsonrpc: "2.0", id: ++id, method, params }, ctx, tools)) as { result?: unknown; error?: { message: string } } | null;
    if (!res || res.error) throw new Error(res?.error?.message ?? `MCP ${method} failed`);
    return res.result;
  };
  return {
    async listTools() {
      const r = (await rpc("tools/list")) as { tools: Array<{ name: string; description: string; inputSchema: Record<string, unknown> }> };
      return r.tools.map((t) => ({ name: t.name, description: t.description, parameters: t.inputSchema }));
    },
    async callTool(name, args) {
      const r = (await rpc("tools/call", { name, arguments: args })) as ToolCallResult;
      if (r.isError) {
        let data: unknown = r.content[0]?.text;
        try { data = JSON.parse(String(data)); } catch { /* keep text */ }
        return { isError: true, data };
      }
      return { isError: false, data: r.structuredContent };
    },
  };
}
