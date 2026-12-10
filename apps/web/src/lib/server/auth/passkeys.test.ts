import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createAuth, type Auth } from "./core";
import { createPasskeys, type RelyingParty } from "./passkeys";

// A software stand-in for a phone's Face ID / fingerprint authenticator: a P-256 key,
// "none" attestation, and the same bytes a phone sends. Flags: UP 0x01, UV 0x04, AT 0x40.

const PW = "correct horse battery";
const ctx = { ip: "1.1.1.1", device: "iPhone · Safari" };
const ORIGIN = "https://baby.example.org:8450";
const rp: RelyingParty = { rpID: "baby.example.org", origins: [ORIGIN] };

type Json = Record<string, unknown>;
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const sha256 = (b: Uint8Array | string) => createHash("sha256").update(b).digest();
const u16 = (n: number) => Buffer.from([n >> 8, n & 255]);
const u32 = (n: number) => Buffer.from([(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255]);

/** Just enough CBOR for an attestation object and a COSE key. */
type Cbor = number | string | Uint8Array | Map<Cbor, Cbor>;
function cbor(v: Cbor): Buffer {
  const head = (major: number, n: number) =>
    n < 24 ? Buffer.from([(major << 5) | n]) : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.concat([Buffer.from([(major << 5) | 25]), u16(n)]);
  if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === "string") return Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)]);
  if (v instanceof Uint8Array) return Buffer.concat([head(2, v.length), v]);
  return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
}

function phone() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" }) as { privateKey: KeyObject; publicKey: KeyObject };
  const jwk = publicKey.export({ format: "jwk" });
  const credId = randomBytes(16);
  const id = b64(credId);
  let handle = "";
  const count = 0; // Synced passkeys (iCloud, Google) always send 0.
  return {
    id,
    create(options: Json, o: { origin?: string; flags?: number; rpId?: string } = {}): Json {
      handle = (options.user as Json).id as string;
      const clientData = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: options.challenge, origin: o.origin ?? ORIGIN, crossOrigin: false }));
      const cose = cbor(
        new Map<Cbor, Cbor>([
          [1, 2],
          [3, -7],
          [-1, 1],
          [-2, Buffer.from(jwk.x!, "base64url")],
          [-3, Buffer.from(jwk.y!, "base64url")],
        ]),
      );
      const authData = Buffer.concat([sha256(o.rpId ?? (options.rp as Json).id as string), Buffer.from([o.flags ?? 0x45]), u32(0), Buffer.alloc(16), u16(credId.length), credId, cose]);
      const att = cbor(new Map<Cbor, Cbor>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]));
      return {
        id,
        rawId: id,
        type: "public-key",
        response: { clientDataJSON: b64(clientData), attestationObject: b64(att), transports: ["internal", "hybrid"] },
        clientExtensionResults: {},
        authenticatorAttachment: "platform",
      };
    },
    get(options: Json, o: { origin?: string; flags?: number; handle?: string } = {}): Json {
      const clientData = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge: options.challenge, origin: o.origin ?? ORIGIN, crossOrigin: false }));
      const authData = Buffer.concat([sha256(options.rpId as string), Buffer.from([o.flags ?? 0x05]), u32(count)]);
      const signature = sign("sha256", Buffer.concat([authData, sha256(clientData)]), privateKey);
      return {
        id,
        rawId: id,
        type: "public-key",
        response: { clientDataJSON: b64(clientData), authenticatorData: b64(authData), signature: b64(signature), userHandle: o.handle ?? handle },
        clientExtensionResults: {},
        authenticatorAttachment: "platform",
      };
    },
  };
}

let clock = Date.UTC(2026, 11, 9, 12);
let auth: Auth | null = null;
afterEach(() => {
  auth?.close();
  auth = null;
});

async function setup() {
  clock = Date.UTC(2026, 11, 9, 12);
  const a = createAuth({ path: ":memory:", now: () => clock, cost: 1024 });
  auth = a;
  const inv = a.createInvite(null, "parent");
  if (!inv.ok) throw new Error(inv.error);
  const r = await a.acceptInvite(inv.token, { name: "Alex", relation: "Dad", email: "alex@example.com", password: PW }, ctx);
  if (!r.ok) throw new Error(r.error);
  const device = a.session(r.token)!.device;
  const pk = createPasskeys(a, { now: () => clock });
  return { a, pk, user: r.user, deviceId: device.id };
}

/** Turns Face ID on for a fresh phone and returns it. */
async function addPhone(s: Awaited<ReturnType<typeof setup>>) {
  const p = phone();
  const o = await s.pk.addOptions({ user: s.user, deviceId: s.deviceId, password: PW, rp });
  if (!o.ok) throw new Error(o.error);
  const added = await s.pk.add({ user: s.user, deviceId: s.deviceId, response: p.create(o.options as unknown as Json), device: "iPhone · Safari", rp });
  expect(added).toEqual({ ok: true });
  return p;
}

const signInWith = async (s: Awaited<ReturnType<typeof setup>>, response: (options: Json) => Json, ip = "2.2.2.2") => {
  const options = (await s.pk.signInOptions(rp)) as unknown as Json;
  return s.pk.signIn({ response: response(options), keep: true, ip, device: "iPhone · Home Screen app", rp });
};

describe("passkeys", () => {
  it("turns Face ID on for a phone and signs in with it", async () => {
    const s = await setup();
    const p = await addPhone(s);
    expect(s.a.listPasskeys(s.user.id)).toEqual([{ id: p.id, device: "iPhone · Safari", createdAt: clock, lastUsedAt: null }]);

    const r = await signInWith(s, (o) => p.get(o));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.keep).toBe(true);
    expect(s.a.session(r.token)?.user.id).toBe(s.user.id);
    expect(s.a.listPasskeys(s.user.id)[0].lastUsedAt).toBe(clock);
    expect(s.a.recentAudit(5).map((e) => e.action)).toContain("passkey-added");
  });

  it("asks for the password before adding one", async () => {
    const s = await setup();
    const o = await s.pk.addOptions({ user: s.user, deviceId: s.deviceId, password: "not my password", rp });
    expect(o).toMatchObject({ ok: false, status: 400 });
  });

  it("refuses another app on the same host (another port)", async () => {
    const s = await setup();
    const p = await addPhone(s);
    const r = await signInWith(s, (o) => p.get(o, { origin: "https://baby.example.org:8123" }));
    expect(r).toMatchObject({ ok: false, status: 401 });
  });

  it("refuses a sign-in without Face ID / fingerprint (a tap alone)", async () => {
    const s = await setup();
    const p = await addPhone(s);
    const r = await signInWith(s, (o) => p.get(o, { flags: 0x01 }));
    expect(r).toMatchObject({ ok: false, status: 401 });
  });

  it("refuses adding one without Face ID / fingerprint", async () => {
    const s = await setup();
    const p = phone();
    const o = await s.pk.addOptions({ user: s.user, deviceId: s.deviceId, password: PW, rp });
    if (!o.ok) throw new Error(o.error);
    const r = await s.pk.add({ user: s.user, deviceId: s.deviceId, response: p.create(o.options as unknown as Json, { flags: 0x41 }), device: "x", rp });
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(s.a.listPasskeys(s.user.id)).toEqual([]);
  });

  it("a challenge works once and only for what it was made for", async () => {
    const s = await setup();
    const p = await addPhone(s);
    const options = (await s.pk.signInOptions(rp)) as unknown as Json;
    const first = await s.pk.signIn({ response: p.get(options), keep: true, ip: "2.2.2.2", device: "d", rp });
    expect(first.ok).toBe(true);
    const again = await s.pk.signIn({ response: p.get(options), keep: true, ip: "2.2.2.2", device: "d", rp });
    expect(again).toMatchObject({ ok: false, status: 401 });

    // An add-a-passkey challenge can't be used to sign in.
    const add = await s.pk.addOptions({ user: s.user, deviceId: s.deviceId, password: PW, rp });
    if (!add.ok) throw new Error(add.error);
    const swapped = await s.pk.signIn({ response: p.get({ challenge: add.options.challenge, rpId: rp.rpID }), keep: true, ip: "2.2.2.2", device: "d", rp });
    expect(swapped).toMatchObject({ ok: false, status: 401 });
  });

  it("an add-a-passkey challenge belongs to the device that asked", async () => {
    const s = await setup();
    const o = await s.pk.addOptions({ user: s.user, deviceId: s.deviceId, password: PW, rp });
    if (!o.ok) throw new Error(o.error);
    const r = await s.pk.add({ user: s.user, deviceId: "d_other", response: phone().create(o.options as unknown as Json), device: "x", rp });
    expect(r).toMatchObject({ ok: false });
  });

  it("challenges run out after 5 minutes", async () => {
    const s = await setup();
    const p = await addPhone(s);
    const options = (await s.pk.signInOptions(rp)) as unknown as Json;
    clock += 6 * 60_000;
    const r = await s.pk.signIn({ response: p.get(options), keep: true, ip: "2.2.2.2", device: "d", rp });
    expect(r).toMatchObject({ ok: false, status: 401 });
  });

  it("a removed passkey stops working and the phone is told to forget it", async () => {
    const s = await setup();
    const p = await addPhone(s);
    expect(s.a.removePasskey(s.user.id, p.id)).toEqual({ ok: true });
    const r = await signInWith(s, (o) => p.get(o));
    expect(r).toMatchObject({ ok: false, status: 401, forget: p.id });
  });

  it("only the owner can remove a passkey", async () => {
    const s = await setup();
    const p = await addPhone(s);
    expect(s.a.removePasskey("u_someone_else", p.id)).toMatchObject({ ok: false, status: 404 });
    expect(s.a.listPasskeys(s.user.id)).toHaveLength(1);
  });

  it("refuses a signature from a different person's handle", async () => {
    const s = await setup();
    const p = await addPhone(s);
    const r = await signInWith(s, (o) => p.get(o, { handle: b64(new TextEncoder().encode("u_other")) }));
    expect(r).toMatchObject({ ok: false, status: 401 });
  });

  it("a reset link and removing the person both remove their passkeys", async () => {
    const s = await setup();
    const p = await addPhone(s);
    const link = s.a.createResetLink(null, s.user.id);
    if (!link.ok) throw new Error(link.error);
    const reset = await s.a.acceptInvite(link.token, { password: "a brand new password" }, ctx);
    expect(reset.ok).toBe(true);
    expect(s.a.getPasskey(p.id)).toBeNull();

    // Removing a person (cascade).
    const inv = s.a.createInvite(s.user.id, "caregiver");
    if (!inv.ok) throw new Error(inv.error);
    const maria = await s.a.acceptInvite(inv.token, { name: "Maria", relation: "Abuela", email: "maria@example.com", password: PW }, ctx);
    if (!maria.ok) throw new Error(maria.error);
    const mariaDevice = s.a.session(maria.token)!.device.id;
    const q = phone();
    const o = await s.pk.addOptions({ user: maria.user, deviceId: mariaDevice, password: PW, rp });
    if (!o.ok) throw new Error(o.error);
    expect(await s.pk.add({ user: maria.user, deviceId: mariaDevice, response: q.create(o.options as unknown as Json), device: "Android phone · Chrome", rp })).toEqual({ ok: true });
    expect(s.a.removeUser(s.user.id, maria.user.id).ok).toBe(true);
    expect(s.a.getPasskey(q.id)).toBeNull();
  });

  it("failed passkey sign-ins count toward the address limit", async () => {
    const s = await setup();
    const p = await addPhone(s);
    for (let i = 0; i < 20; i++) await signInWith(s, (o) => p.get(o, { flags: 0x01 }), "9.9.9.9");
    const r = await signInWith(s, (o) => p.get(o), "9.9.9.9");
    expect(r).toMatchObject({ ok: false, status: 429 });
  });
});
