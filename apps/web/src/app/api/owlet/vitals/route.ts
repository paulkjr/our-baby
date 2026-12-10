import { connection } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { demoFromUrl } from "@/lib/owlet/demo";
import { getOwletVitals } from "@/lib/server/ha";
import { badRange, NO_STORE, parseRange } from "@/lib/server/range";

const MAX_SPAN = 25 * 60 * 60_000;

/** Heart rate and SpO₂ during one time range, e.g. a sleep session. */
export async function GET(request: Request) {
  await connection();
  const who = await requireUser();
  if (who instanceof Response) return who;
  const range = parseRange(request.url, MAX_SPAN);
  if (!range) return badRange("25 hours");
  return Response.json(await getOwletVitals(range.from, range.to, Date.now(), demoFromUrl(request.url)), { headers: NO_STORE });
}
