import { route } from "@/lib/http";
import { runTool } from "@/lib/toolHttp";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  route(async (r) => runTool(r, "track_order", { order_id: (await ctx.params).id }))(req);
