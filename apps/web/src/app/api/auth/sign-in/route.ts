import { auth, clientIp, deviceLabel, failure, json, readJson, refuseCrossSite, setSessionCookie, str } from "@/lib/server/auth";

/** { email, password, keep } → 200 and the session cookie, 401 "don't match", or 429 with how long to wait. */
export async function POST(req: Request) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const r = await auth().signIn({
    email: str(body.email),
    password: str(body.password),
    keep: body.keep !== false,
    ip: clientIp(req),
    device: deviceLabel(req.headers.get("user-agent")),
  });
  if (!r.ok) return failure(r);
  await setSessionCookie(req, r.token, r.keep);
  return json({ ok: true });
}
