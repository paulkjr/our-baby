import { auth, clearSessionCookie, clientIp, json, refuseCrossSite, sessionToken } from "@/lib/server/auth";

/** Ends this device's session. */
export async function POST(req: Request) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  auth().signOut(await sessionToken(), clientIp(req));
  await clearSessionCookie();
  return json({ ok: true });
}
