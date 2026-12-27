// src/lib/toolHttp.ts
// REST endpoints are thin adapters over the SAME tool implementations the MCP server uses,
// so the REST API and the MCP server can never disagree about a rule.

import { mcpTools } from "@/mcp/tools";
import { commerceDeps, jsonResponse, requireUser } from "./http";

export async function runTool(req: Request, name: string, args: unknown): Promise<Response> {
  const user = await requireUser(req);
  const tool = mcpTools.find((t) => t.name === name);
  if (!tool) throw new Error(`unknown tool ${name}`);
  return jsonResponse(await tool.run({ user, deps: commerceDeps() }, tool.parse(args)));
}

export const queryArgs = (req: Request): Record<string, string> => Object.fromEntries(new URL(req.url).searchParams);
