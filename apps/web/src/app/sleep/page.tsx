import type { Metadata } from "next";
import { SleepScreen } from "@/components/screens/SleepScreen";
import { ClientData } from "@/components/shell/ClientData";

export const metadata: Metadata = { title: "Sleep" };

export default function Page() {
  return (
    <ClientData>
      <SleepScreen />
    </ClientData>
  );
}
