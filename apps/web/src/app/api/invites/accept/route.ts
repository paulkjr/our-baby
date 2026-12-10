import { auth, clientIp, deviceLabel, failure, json, readJson, refuseCrossSite, sessionToken, setSessionCookie, str } from "@/lib/server/auth";

/** Uses an invite: { token, name, relation, email, password, keep } to join, or { token, password, keep } for a reset link. */
export async function POST(req: Request) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const ip = clientIp(req);
  const r = await auth().acceptInvite(
    str(body.token),
    { name: str(body.name), relation: str(body.relation), email: str(body.email), password: str(body.password), keep: body.keep !== false },
    { ip, device: deviceLabel(req.headers.get("user-agent")) },
  );
  if (!r.ok) return failure(r);
  // Whoever was signed in on this device before is signed out here.
  auth().signOut(await sessionToken(), ip);
  await setSessionCookie(req, r.token, r.keep);
  // The new person's id, so the invite page can save their picture next.
  return json({ ok: true, id: r.user.id });
}
