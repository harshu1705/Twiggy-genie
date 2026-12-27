// POST /mcp : the Twiggy MCP server (Streamable HTTP, stateless, bearer token per user).
import { authDeps, commerceDeps } from "@/lib/http";
import { handleMcpHttp } from "@/mcp/protocol";
import { mcpTools, type McpContext } from "@/mcp/tools";
import { authenticate } from "@/services/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handler = (req: Request) =>
  handleMcpHttp<McpContext>(req, {
    tools: mcpTools,
    authenticate: async (header) => ({ user: await authenticate(authDeps(), header), deps: commerceDeps() }),
  });

export const POST = handler;
export const GET = handler;
export const DELETE = handler;
export const OPTIONS = handler;
