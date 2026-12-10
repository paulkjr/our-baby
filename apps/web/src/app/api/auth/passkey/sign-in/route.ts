import { clientIp, deviceLabel, json, passkeys, readJson, refuseCrossSite, relyingParty, setSessionCookie } from "@/lib/server/auth";

/**
 * Face ID / fingerprint sign-in (signed out).
 * {} → { options } for the phone. { response, keep } → 200 and the session cookie, or an
 * error (with `forget` when Our Baby no longer has that passkey).
 */
export async function POST(req: Request) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const rp = relyingParty(req);
  if (body.response === undefined) return json({ options: await passkeys().signInOptions(rp) });
  const r = await passkeys().signIn({
    response: body.response,
    keep: body.keep !== false,
    ip: clientIp(req),
    device: deviceLabel(req.headers.get("user-agent")),
    rp,
  });
  if (!r.ok) {
    return json({ error: r.error, ...(r.forget ? { forget: r.forget } : {}) }, r.status, r.retryAfter ? { "Retry-After": String(r.retryAfter) } : {});
  }
  await setSessionCookie(req, r.token, r.keep);
  return json({ ok: true });
}
