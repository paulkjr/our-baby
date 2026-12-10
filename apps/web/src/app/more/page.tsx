import type { Metadata } from "next";
import { MoreScreen } from "@/components/screens/MoreScreen";
import { ClientData } from "@/components/shell/ClientData";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <ClientData>
      <MoreScreen />
    </ClientData>
  );
}
