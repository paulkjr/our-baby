import { auth, clientIp, failure, json, refuseCrossSite, requireUser } from "@/lib/server/auth";

/** Cancels an open invite or reset link. Parents only. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser("parent");
  if (who instanceof Response) return who;
  const r = auth().revokeInvite(who.user.id, (await params).id, clientIp(req));
  return r.ok ? json({ ok: true }) : failure(r);
}
