import { connection } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { demoFromUrl } from "@/lib/owlet/demo";
import { getOwletSleep } from "@/lib/server/ha";
import { badRange, NO_STORE, parseRange } from "@/lib/server/range";

const MAX_SPAN = 11 * 24 * 60 * 60_000;

/** Periods the sock reported as asleep (suggestions; Our Baby never counts them on its own). */
export async function GET(request: Request) {
  await connection();
  const who = await requireUser();
  if (who instanceof Response) return who;
  const range = parseRange(request.url, MAX_SPAN);
  if (!range) return badRange("11 days");
  return Response.json(await getOwletSleep(range.from, range.to, Date.now(), demoFromUrl(request.url)), { headers: NO_STORE });
}
