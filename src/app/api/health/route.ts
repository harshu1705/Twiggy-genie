import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { jsonResponse, route } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async () => {
  await getDb().execute(sql`select 1`);
  return jsonResponse({ ok: true });
});
