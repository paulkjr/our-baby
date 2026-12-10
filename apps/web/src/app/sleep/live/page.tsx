import type { Metadata } from "next";
import { SleepLiveScreen } from "@/components/screens/SleepLiveScreen";
import { ClientData } from "@/components/shell/ClientData";

export const metadata: Metadata = { title: "Live monitoring · Sleep" };

export default function Page() {
  return (
    <ClientData>
      <SleepLiveScreen />
    </ClientData>
  );
}
