import { auth, clientIp, failure, json, publicOrigin, refuseCrossSite, requireUser } from "@/lib/server/auth";

/** A one-time link that lets someone choose a new password (48 hours). Parents only. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser("parent");
  if (who instanceof Response) return who;
  const r = auth().createResetLink(who.user.id, (await params).id, clientIp(req));
  if (!r.ok) return failure(r);
  return json({ id: r.id, url: `${publicOrigin(req)}/invite#${r.token}`, expiresAt: r.expiresAt });
}
