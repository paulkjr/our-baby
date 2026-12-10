import { connection } from "next/server";
import { auth, clientIp, deviceLabel, failure, json, passkeys, readJson, refuseCrossSite, relyingParty, requireUser, str } from "@/lib/server/auth";

/** Your Face ID / fingerprint sign-ins. */
export async function GET() {
  await connection();
  const who = await requireUser();
  if (who instanceof Response) return who;
  return json({ passkeys: auth().listPasskeys(who.user.id) });
}

/**
 * { action: "options", password } → { options } to make a passkey on this phone (the password is checked first).
 * { action: "add", response } → saves it. { action: "remove", id } → removes one of yours.
 */
export async function POST(req: Request) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser();
  if (who instanceof Response) return who;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const action = str(body.action);
  if (action === "options") {
    const r = await passkeys().addOptions({ user: who.user, deviceId: who.device.id, password: str(body.password), rp: relyingParty(req) });
    return r.ok ? json({ options: r.options }) : failure(r);
  }
  if (action === "add") {
    const r = await passkeys().add({
      user: who.user,
      deviceId: who.device.id,
      response: body.response,
      device: deviceLabel(req.headers.get("user-agent")),
      ip: clientIp(req),
      rp: relyingParty(req),
    });
    if (!r.ok) return failure(r);
    return json({ passkeys: auth().listPasskeys(who.user.id) });
  }
  if (action === "remove") {
    const r = auth().removePasskey(who.user.id, str(body.id), clientIp(req));
    if (!r.ok) return failure(r);
    return json({ passkeys: auth().listPasskeys(who.user.id) });
  }
  return json({ error: "Unknown action." }, 400);
}
