import { readJson, route } from "@/lib/http";
import { runTool } from "@/lib/toolHttp";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = route((req) => runTool(req, "view_cart", {}));
export const POST = route(async (req) => runTool(req, "add_to_cart", await readJson(req)));
