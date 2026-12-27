import { commerceDeps, jsonResponse, readJson, requireUser, route } from "@/lib/http";
import { runTool } from "@/lib/toolHttp";
import { listOrders } from "@/services/orders";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = route(async (req) => jsonResponse({ orders: await listOrders(commerceDeps(), await requireUser(req)) }));
export const POST = route(async (req) => runTool(req, "place_order", await readJson(req)));
