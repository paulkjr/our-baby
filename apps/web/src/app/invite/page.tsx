import type { Metadata } from "next";
import { Suspense } from "react";
import { InviteScreen } from "@/components/auth/InviteScreen";

export const metadata: Metadata = { title: "Join Our Baby", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page() {
  return (
    <Suspense>
      <InviteScreen />
    </Suspense>
  );
}
