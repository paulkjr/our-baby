import type { Metadata } from "next";
import { Suspense } from "react";
import { SleepAnalyticsRoute } from "@/components/screens/SleepAnalyticsScreen";
import { ClientData, ScreenSkeleton } from "@/components/shell/ClientData";

export const metadata: Metadata = { title: "Analytics · Sleep" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ClientData>
        <SleepAnalyticsRoute />
      </ClientData>
    </Suspense>
  );
}
