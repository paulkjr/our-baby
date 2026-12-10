import { isRole } from "@/lib/server/auth/core";
import { auth, clientIp, failure, json, publicOrigin, readJson, refuseCrossSite, requireUser } from "@/lib/server/auth";

/** { role } → a one-time invite link (48 hours). Parents only. */
export async function POST(req: Request) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser("parent");
  if (who instanceof Response) return who;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const role = isRole(body.role) ? body.role : "caregiver";
  const r = auth().createInvite(who.user.id, role, clientIp(req));
  if (!r.ok) return failure(r);
  return json({ id: r.id, url: `${publicOrigin(req)}/invite#${r.token}`, expiresAt: r.expiresAt });
}
