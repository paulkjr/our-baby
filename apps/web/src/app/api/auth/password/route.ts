import { auth, clientIp, failure, json, readJson, refuseCrossSite, requireUser, str } from "@/lib/server/auth";

/** { current, next } → changes your own password and signs out your other devices. */
export async function POST(req: Request) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser();
  if (who instanceof Response) return who;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const r = await auth().changePassword(who.user.id, who.device.id, str(body.current), str(body.next), clientIp(req));
  return r.ok ? json({ ok: true }) : failure(r);
}
