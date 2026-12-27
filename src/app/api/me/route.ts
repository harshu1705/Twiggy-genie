import { profileUpdateSchema } from "@/domain/profile";
import { parseOrThrow } from "@/domain/validation";
import { authDeps, jsonResponse, readJson, requireUser, route } from "@/lib/http";
import { toPublicUser, updateProfile } from "@/services/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const user = await requireUser(req);
  return jsonResponse({ user: toPublicUser(user) });
});

export const PATCH = route(async (req) => {
  const user = await requireUser(req);
  const patch = parseOrThrow(profileUpdateSchema, await readJson(req));
  return jsonResponse({ user: await updateProfile(authDeps(), user.id, patch) });
});
