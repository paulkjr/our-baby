import { demoLog } from "@/lib/server/log-api";

/** Demo mode on, or "Start for real" (parents only). */
export async function POST(request: Request) {
  return demoLog(request);
}
