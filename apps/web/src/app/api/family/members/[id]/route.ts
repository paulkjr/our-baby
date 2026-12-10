import { isRole } from "@/lib/server/auth/core";
import { auth, clientIp, failure, json, readJson, refuseCrossSite, requireUser } from "@/lib/server/auth";

type Ctx = { params: Promise<{ id: string }> };

/** { role } → changes someone's role. Parents only; there is always at least one parent. */
export async function PATCH(req: Request, { params }: Ctx) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser("parent");
  if (who instanceof Response) return who;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  if (!isRole(body.role)) return json({ error: "Pick a role." }, 400);
  const r = auth().setRole(who.user.id, (await params).id, body.role, clientIp(req));
  return r.ok ? json({ ok: true }) : failure(r);
}

/** Removes someone and signs out all their devices. Parents only. */
export async function DELETE(req: Request, { params }: Ctx) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser("parent");
  if (who instanceof Response) return who;
  const r = auth().removeUser(who.user.id, (await params).id, clientIp(req));
  return r.ok ? json({ ok: true }) : failure(r);
}
