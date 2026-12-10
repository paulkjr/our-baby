import type { Metadata } from "next";
import { Suspense } from "react";
import { SleepHistoryRoute } from "@/components/screens/SleepHistoryScreen";
import { ClientData, ScreenSkeleton } from "@/components/shell/ClientData";

export const metadata: Metadata = { title: "History · Sleep" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ClientData>
        <SleepHistoryRoute />
      </ClientData>
    </Suspense>
  );
}
