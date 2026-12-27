import { route } from "@/lib/http";
import { runTool } from "@/lib/toolHttp";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  route(async (r) => runTool(r, "cancel_order", { order_id: (await ctx.params).id }))(req);
