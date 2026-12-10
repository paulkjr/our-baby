// Passkeys: sign in with Face ID, Touch ID or a fingerprint instead of the password.
//
// The phone keeps a private key and unlocks it with the face or finger; Our Baby only
// ever sees the public key and a signature. Nothing about the face or finger leaves the phone.
//
// Security notes:
// - The relying party is PUBLIC_ORIGIN's host, and the origin must match PUBLIC_ORIGIN
//   exactly. Other apps on the same host (another port) can't use these passkeys here.
// - Face ID / fingerprint is required (user verification), never just a tap.
// - Challenges live in memory for 5 minutes and work once. A sign-in challenge can't be
//   used to add a passkey, and an add-passkey challenge belongs to one signed-in device.
// - Adding a passkey asks for the password again, so a phone left signed in can't
//   quietly add a lasting way in. A parent's reset link removes the person's passkeys.
// - Failed passkey sign-ins count against the same per-address limit as passwords.

import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import type { Auth, Done, Failure, Signed, User } from "./core";

/** Who checks the passkeys: the host (no port) and the exact page addresses allowed. */
export interface RelyingParty {
  rpID: string;
  origins: string[];
}

const CHALLENGE_TTL = 5 * 60_000;
const CHALLENGES_MAX = 500;
const ID_MAX = 1024;

type Purpose = { kind: "sign-in" } | { kind: "add"; userId: string; deviceId: string };

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const okId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= ID_MAX;

/** The person's id as the passkey's user handle (never the email). */
const userHandle = (u: Pick<User, "id">) => new TextEncoder().encode(u.id);

export type Passkeys = ReturnType<typeof createPasskeys>;

export function createPasskeys(auth: Auth, opts: { now?: () => number } = {}) {
  const now = opts.now ?? Date.now;
  const challenges = new Map<string, Purpose & { expires: number }>();

  function remember(challenge: string, purpose: Purpose) {
    const t = now();
    for (const [c, v] of challenges) if (v.expires <= t) challenges.delete(c);
    // Full of unused ones (someone loading the sign-in page over and over): drop the oldest.
    while (challenges.size >= CHALLENGES_MAX) challenges.delete(challenges.keys().next().value as string);
    challenges.set(challenge, { ...purpose, expires: t + CHALLENGE_TTL });
  }

  /** Uses a challenge up. True only if it is live and was made for exactly this. */
  function take(challenge: string, want: Purpose) {
    const c = challenges.get(challenge);
    challenges.delete(challenge);
    if (!c || c.expires <= now() || c.kind !== want.kind) return false;
    return want.kind === "sign-in" || (c.kind === "add" && c.userId === want.userId && c.deviceId === want.deviceId);
  }

  // ---- sign in -------------------------------------------------------------

  /** For the sign-in page: the phone offers any Our Baby passkey it has (no email needed). */
  async function signInOptions(rp: RelyingParty): Promise<PublicKeyCredentialRequestOptionsJSON> {
    const options = await generateAuthenticationOptions({ rpID: rp.rpID, userVerification: "required", timeout: CHALLENGE_TTL });
    remember(options.challenge, { kind: "sign-in" });
    return options;
  }

  async function signIn(input: { response: unknown; keep: boolean; ip: string; device: string; rp: RelyingParty }): Promise<
    Signed | (Failure & { forget?: string })
  > {
    const wait = auth.passkeyWait(input.ip);
    if (wait) return { ok: false, status: 429, error: "Too many tries. Wait a moment and try again.", retryAfter: Math.ceil(wait / 1000) };
    const response = input.response;
    if (!isObject(response) || !okId(response.id) || !isObject(response.response)) {
      return { ok: false, status: 400, error: "That sign-in didn't come through. Try again." };
    }
    const key = auth.getPasskey(response.id);
    if (!key) {
      auth.passkeyFailed(input.ip, "unknown passkey");
      // `forget`: the page can tell the phone to drop a passkey Our Baby no longer has.
      return {
        ok: false,
        status: 401,
        error: "This sign-in was removed from Our Baby. Use your password, then turn it on again in Settings.",
        forget: response.id,
      };
    }
    let verified = false;
    let counter = key.counter;
    try {
      const r = await verifyAuthenticationResponse({
        response: response as unknown as AuthenticationResponseJSON,
        expectedChallenge: (c) => take(c, { kind: "sign-in" }),
        expectedOrigin: input.rp.origins,
        expectedRPID: input.rp.rpID,
        credential: { id: key.id, publicKey: key.publicKey, counter: key.counter, transports: key.transports },
        requireUserVerification: true,
      });
      const handle = (response.response as Record<string, unknown>).userHandle;
      const sameUser = handle === undefined || handle === null || handle === Buffer.from(userHandle({ id: key.userId })).toString("base64url");
      verified = r.verified && sameUser;
      counter = r.authenticationInfo.newCounter;
    } catch {
      verified = false;
    }
    if (!verified) {
      auth.passkeyFailed(input.ip, "check failed");
      return { ok: false, status: 401, error: "That sign-in didn't work. Try again, or use your password." };
    }
    return auth.passkeySignIn({ id: key.id, counter, keep: input.keep, ip: input.ip, device: input.device });
  }

  // ---- add one (signed in) -------------------------------------------------------

  /** Checks the password, then gives the phone what it needs to make a passkey. */
  async function addOptions(input: { user: User; deviceId: string; password: string; rp: RelyingParty }): Promise<
    { ok: true; options: PublicKeyCredentialCreationOptionsJSON } | Failure
  > {
    const checked = await auth.confirmPassword(input.user.id, input.password);
    if (!checked.ok) return checked;
    const options = await generateRegistrationOptions({
      rpName: "Our Baby",
      rpID: input.rp.rpID,
      userID: userHandle(input.user),
      userName: input.user.email,
      userDisplayName: input.user.name,
      attestationType: "none",
      excludeCredentials: auth.passkeyIds(input.user.id),
      // This phone's own Face ID / fingerprint, kept on the phone (or its iCloud / Google keychain).
      authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" },
      timeout: CHALLENGE_TTL,
    });
    remember(options.challenge, { kind: "add", userId: input.user.id, deviceId: input.deviceId });
    return { ok: true, options };
  }

  async function add(input: { user: User; deviceId: string; response: unknown; device: string; ip?: string; rp: RelyingParty }): Promise<Done | Failure> {
    const response = input.response;
    if (!isObject(response) || !okId(response.id) || !isObject(response.response)) {
      return { ok: false, status: 400, error: "That didn't come through. Try again." };
    }
    try {
      const r = await verifyRegistrationResponse({
        response: response as unknown as RegistrationResponseJSON,
        expectedChallenge: (c) => take(c, { kind: "add", userId: input.user.id, deviceId: input.deviceId }),
        expectedOrigin: input.rp.origins,
        expectedRPID: input.rp.rpID,
        requireUserVerification: true,
      });
      if (!r.verified) throw new Error("not verified");
      const c = r.registrationInfo.credential;
      return auth.addPasskey(
        input.user.id,
        { id: c.id, publicKey: c.publicKey, counter: c.counter, transports: c.transports ?? [], device: input.device },
        input.ip,
      );
    } catch {
      return { ok: false, status: 400, error: "That didn't work. Start again from the beginning." };
    }
  }

  return { signInOptions, signIn, addOptions, add };
}
