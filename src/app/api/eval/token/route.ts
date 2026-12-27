import { evalTokenSchema } from "@/domain/profile";
import { parseOrThrow } from "@/domain/validation";
import { authDeps, clientIp, jsonResponse, readJson, route } from "@/lib/http";
import { enforceRateLimit } from "@/lib/rateLimit";
import { createEvalUser } from "@/services/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Contract (from the brief): POST {diet, allergens, city, budget} -> {"token": "..."}
// Creates a fresh isolated user; the token works as the MCP bearer token.
export const POST = route(async (req) => {
  const deps = authDeps();
  await enforceRateLimit(deps.db, `evaltoken:${clientIp(req)}`, 120, 60);
  const input = parseOrThrow(evalTokenSchema, await readJson(req));
  const { token } = await createEvalUser(deps, input);
  return jsonResponse({ token });
});
