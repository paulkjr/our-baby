import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarRoute } from "@/components/calendar/CalendarScreen";
import { ClientData, ScreenSkeleton } from "@/components/shell/ClientData";

export const metadata: Metadata = { title: "Calendar" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ClientData>
        <CalendarRoute />
      </ClientData>
    </Suspense>
  );
}
