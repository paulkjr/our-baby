import { connection } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { demoFromUrl } from "@/lib/owlet/demo";
import { getOwletLive } from "@/lib/server/ha";
import { NO_STORE } from "@/lib/server/range";

/** Current Owlet readings and connection status (informational monitoring data). */
/** ?demo=<scenario>: the in-app demo (made-up readings, labelled as such). */
export async function GET(request: Request) {
  // First: never prerender this (it reads env and asks Home Assistant per request).
  await connection();
  const who = await requireUser();
  if (who instanceof Response) return who;
  return Response.json(await getOwletLive(Date.now(), demoFromUrl(request.url)), { headers: NO_STORE });
}
