import type { Metadata } from "next";
import { DiaperScreen } from "@/components/screens/DiaperScreen";
import { ClientData } from "@/components/shell/ClientData";

export const metadata: Metadata = { title: "Diapers" };

export default function Page() {
  return (
    <ClientData>
      <DiaperScreen />
    </ClientData>
  );
}
