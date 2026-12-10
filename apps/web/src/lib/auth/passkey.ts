// Browser side of Face ID / fingerprint sign-in (passkeys). The checks are on the server
// (src/lib/server/auth/passkeys.ts); the phone does the face or finger itself.

import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";

export type BioIcon = "face" | "finger" | "key";
/** What this phone calls it: "Face ID" on an iPhone, "fingerprint" on Android, "Touch ID" on a Mac. */
export interface Bio {
  /** In a sentence: "Sign in with Face ID", "Sign in with fingerprint". */
  name: string;
  /** As a title: "Face ID sign-in", "Fingerprint sign-in". */
  title: string;
  icon: BioIcon;
}

export function bio(): Bio {
  const ua = navigator.userAgent;
  const ipad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || ipad) return { name: "Face ID", title: "Face ID", icon: "face" };
  if (/Android/.test(ua)) return { name: "fingerprint", title: "Fingerprint", icon: "finger" };
  if (/Macintosh|Mac OS X/.test(ua)) return { name: "Touch ID", title: "Touch ID", icon: "finger" };
  if (/Windows/.test(ua)) return { name: "Windows Hello", title: "Windows Hello", icon: "face" };
  return { name: "a passkey", title: "Passkey", icon: "key" };
}

/** This browser can make and use passkeys (false while rendering on the server). */
export const canPasskey = () => typeof window !== "undefined" && browserSupportsWebAuthn();

type Options = Parameters<typeof startAuthentication>[0]["optionsJSON"];
type AddOptions = Parameters<typeof startRegistration>[0]["optionsJSON"];
export type { AddOptions, Options as SignInOptions };

/** The person closed the Face ID / fingerprint prompt (or the phone had nothing to offer). */
export const cancelled = (e: unknown) => e instanceof Error && (e.name === "NotAllowedError" || e.name === "AbortError");
/** This phone already has a passkey for this person. */
export const alreadyOn = (e: unknown) => e instanceof Error && e.name === "InvalidStateError";

/** Runs the phone's Face ID / fingerprint prompt to sign in. Call it straight from the tap. */
export const askPhone = (optionsJSON: Options) => startAuthentication({ optionsJSON });
/** Runs the phone's prompt to make a passkey. Call it straight from the tap. */
export const makeOnPhone = (optionsJSON: AddOptions) => startRegistration({ optionsJSON });

/** Tells the phone to drop a passkey Our Baby no longer has (where the phone supports it). */
export function forgetOnPhone(credentialId: string) {
  const P = window.PublicKeyCredential as unknown as
    | { signalUnknownCredential?: (o: { rpId: string; credentialId: string }) => Promise<void> }
    | undefined;
  P?.signalUnknownCredential?.({ rpId: location.hostname, credentialId }).catch(() => {});
}

const THIS_PHONE = "our-baby:passkey";
/** The passkey made on this phone, to label it "This phone" in Settings. */
export const thisPhonesPasskey = () => {
  try {
    return localStorage.getItem(THIS_PHONE);
  } catch {
    return null;
  }
};
export const rememberThisPhone = (id: string | null) => {
  try {
    if (id) localStorage.setItem(THIS_PHONE, id);
    else localStorage.removeItem(THIS_PHONE);
  } catch {}
};
