import type { Metadata } from "next";
import { Suspense } from "react";
import { JournalRoute } from "@/components/screens/JournalScreen";
import { ClientData, ScreenSkeleton } from "@/components/shell/ClientData";

export const metadata: Metadata = { title: "Journal" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ClientData>
        <JournalRoute />
      </ClientData>
    </Suspense>
  );
}
