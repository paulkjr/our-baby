import type { BabyEvent } from "@/lib/types";
import type { Tone } from "@/components/ui/StatTile";
import { BothIcon, BottleIcon, BreastIcon, DirtyIcon, MoonIcon, NapIcon, WetIcon } from "@/components/art/icons";

export function eventTone(e: BabyEvent): Tone {
  return e.type === "bottle" || e.type === "breastfeed" ? "feed" : e.type === "sleep" ? "sleep" : "diaper";
}

export function EventIcon({ e, className = "size-5" }: { e: BabyEvent; className?: string }) {
  switch (e.type) {
    case "bottle":
      return <BottleIcon className={className} />;
    case "breastfeed":
      return <BreastIcon className={className} />;
    case "sleep":
      return e.detail.kind === "night" ? <MoonIcon className={className} /> : <NapIcon className={className} />;
    case "diaper":
      return e.detail.kind === "wet" ? (
        <WetIcon className={className} />
      ) : e.detail.kind === "dirty" ? (
        <DirtyIcon className={className} />
      ) : (
        <BothIcon className={className} />
      );
  }
}
