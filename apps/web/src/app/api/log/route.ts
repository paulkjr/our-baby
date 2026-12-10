import { connection } from "next/server";
import { getLog } from "@/lib/server/log-api";

/** The shared log: everything after ?since=<seq> (or all of it on a first visit). */
export async function GET(request: Request) {
  await connection();
  return getLog(request);
}
