import { HomeScreen } from "@/components/screens/HomeScreen";
import { ClientData } from "@/components/shell/ClientData";

export default function HomePage() {
  return (
    <ClientData>
      <HomeScreen />
    </ClientData>
  );
}
