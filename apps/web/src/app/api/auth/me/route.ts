import { connection } from "next/server";
import { json, meOf, requireUser } from "@/lib/server/auth";

/** Who is signed in on this device, or 401. */
export async function GET() {
  await connection();
  const who = await requireUser();
  if (who instanceof Response) return who;
  return json(meOf(who));
}
