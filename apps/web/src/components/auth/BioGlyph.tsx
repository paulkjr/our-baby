import { FingerprintPattern, KeyRound, ScanFace } from "lucide-react";
import type { BioIcon } from "@/lib/auth/passkey";

/** Face ID's face, Android's fingerprint, or a key elsewhere. */
export function BioGlyph({ icon, className }: { icon: BioIcon; className?: string }) {
  const Icon = icon === "face" ? ScanFace : icon === "finger" ? FingerprintPattern : KeyRound;
  return <Icon className={className} aria-hidden />;
}
