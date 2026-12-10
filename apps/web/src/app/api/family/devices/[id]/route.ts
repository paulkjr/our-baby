import { auth, clearSessionCookie, clientIp, failure, json, refuseCrossSite, requireUser } from "@/lib/server/auth";

/** Signs out one device: your own, or (parents) anyone's. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser();
  if (who instanceof Response) return who;
  const { id } = await params;
  const r = auth().endDevice(who.user.id, id, clientIp(req));
  if (!r.ok) return failure(r);
  if (id === who.device.id) await clearSessionCookie();
  return json({ ok: true });
}
