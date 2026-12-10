import { importLog } from "@/lib/server/log-api";

/** A backup file added to the shared log (parents only). */
export async function POST(request: Request) {
  return importLog(request);
}
