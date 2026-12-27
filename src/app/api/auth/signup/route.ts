import { signupSchema } from "@/domain/profile";
import { parseOrThrow } from "@/domain/validation";
import { authDeps, clientIp, jsonResponse, readJson, route } from "@/lib/http";
import { enforceRateLimit } from "@/lib/rateLimit";
import { signup } from "@/services/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const deps = authDeps();
  await enforceRateLimit(deps.db, `signup:${clientIp(req)}`, 10, 60);
  const input = parseOrThrow(signupSchema, await readJson(req));
  const { user, token } = await signup(deps, input);
  return jsonResponse({ user, token }, 201);
});
