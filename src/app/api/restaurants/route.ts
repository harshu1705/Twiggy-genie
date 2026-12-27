import { route } from "@/lib/http";
import { queryArgs, runTool } from "@/lib/toolHttp";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = route((req) => runTool(req, "search_restaurants", queryArgs(req)));
