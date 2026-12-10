import { syncLog } from "@/lib/server/log-api";

/** A phone's changes to the shared log, answered with what changed since its last visit. */
export async function POST(request: Request) {
  return syncLog(request);
}
