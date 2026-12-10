import type { InviteView } from "@/lib/auth/shared";
import { displayName } from "@/lib/server/auth/core";
import { auth, babyName, clientIp, json, readJson, refuseCrossSite, sessionToken, str } from "@/lib/server/auth";

/**
 * { token } → what an invite link is for, without using it. A POST so the token
 * stays out of addresses and access logs (the page keeps it after the # too).
 */
export async function POST(req: Request) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const a = auth();
  const who = a.session(await sessionToken());
  const view: InviteView = { ...a.peekInvite(str(body.token), clientIp(req)), baby: babyName(), signedInAs: who ? displayName(who.user) : null };
  return json(view);
}
