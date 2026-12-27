import { readJson, route } from "@/lib/http";
import { runTool } from "@/lib/toolHttp";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = route(async (req) => runTool(req, "preview_order", await readJson(req)));
