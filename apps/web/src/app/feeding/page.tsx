import type { Metadata } from "next";
import { FeedingScreen } from "@/components/screens/FeedingScreen";
import { ClientData } from "@/components/shell/ClientData";

export const metadata: Metadata = { title: "Feeding" };

export default function Page() {
  return (
    <ClientData>
      <FeedingScreen />
    </ClientData>
  );
}
