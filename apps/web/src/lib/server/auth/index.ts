import "server-only";

// The Next.js side of accounts: the shared database, the session cookie, and the
// checks every API route runs itself (proxy.ts only looks for the cookie).
//
// Settings (in .env.local on the machine that runs Our Baby):
// - OUR_BABY_DATA_DIR: folder for our-baby.db (default: .data next to package.json; git-ignored)
// - PUBLIC_ORIGIN: the public address, e.g. https://baby.example.com. Invite links use it,
//   and it is accepted as a same-site origin. Several may be given, comma-separated.
// - TRUST_PROXY=1: only when a reverse proxy sits in front. Then the client address is the last
//   X-Forwarded-For hop and https is read from X-Forwarded-Proto/Host.
// - COOKIE_SECURE=1: always mark the session cookie Secure.
// - OUR_BABY_NAME: the baby's name on the invite page (default Mila; set it in .env).

import { join } from "node:path";
import { cookies } from "next/headers";
import { SESSION_COOKIE, type Me } from "@/lib/auth/shared";
import { NO_STORE } from "@/lib/server/range";
import { atLeast, createAuth, displayName, SESSION_TTL, type Auth, type Device, type Failure, type Role, type User } from "./core";
import { createPasskeys, type Passkeys, type RelyingParty } from "./passkeys";

const g = globalThis as typeof globalThis & { __ourBabyAuth?: Auth; __ourBabyPasskeys?: Passkeys };

export function dataDir() {
  return process.env.OUR_BABY_DATA_DIR || join(process.cwd(), ".data");
}

/** The accounts database, opened on first use (never while building). */
export function auth(): Auth {
  return (g.__ourBabyAuth ??= createAuth({ path: join(dataDir(), "our-baby.db") }));
}

/** Face ID / fingerprint sign-in (its challenges live in memory with it). */
export function passkeys(): Passkeys {
  return (g.__ourBabyPasskeys ??= createPasskeys(auth()));
}

export const babyName = () => process.env.OUR_BABY_NAME || "Mila";

const trustProxy = () => process.env.TRUST_PROXY === "1";

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

export function failure(f: Failure) {
  return json({ error: f.error }, f.status, f.retryAfter ? { "Retry-After": String(f.retryAfter) } : {});
}

/** The address sign-in limits count against. Without a trusted proxy every request is local. */
export function clientIp(req: Request): string {
  if (trustProxy()) {
    const hop = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
    if (hop) return hop.slice(0, 64);
  }
  return "local";
}

function requestHost(req: Request) {
  return (trustProxy() && req.headers.get("x-forwarded-host")) || req.headers.get("host") || new URL(req.url).host;
}

function requestProto(req: Request) {
  const fwd = trustProxy() ? req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() : null;
  return fwd || new URL(req.url).protocol.replace(":", "");
}

const configuredOrigins = () =>
  (process.env.PUBLIC_ORIGIN ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);

/** Where invite links point: PUBLIC_ORIGIN, else the address this request came in on. */
export function publicOrigin(req: Request) {
  return configuredOrigins()[0] ?? `${requestProto(req)}://${requestHost(req)}`;
}

/**
 * Who passkeys belong to: PUBLIC_ORIGIN's host, and only PUBLIC_ORIGIN's exact address may
 * use them (another app on the same host, on another port, can't). Without PUBLIC_ORIGIN,
 * the address this request came in on.
 */
export function relyingParty(req: Request): RelyingParty {
  const configured = configuredOrigins();
  const origins = configured.length ? configured : [`${requestProto(req)}://${requestHost(req)}`];
  return { rpID: new URL(origins[0]).hostname, origins };
}

const isHttps = (req: Request) => process.env.COOKIE_SECURE === "1" || requestProto(req) === "https";

/**
 * Changes must come from Our Baby's own pages: a form or script on another site
 * can't sign someone in, invite people or change roles with their cookie.
 */
export function refuseCrossSite(req: Request): Response | null {
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  const allowed = new Set(configuredOrigins());
  const host = requestHost(req);
  allowed.add(`http://${host}`).add(`https://${host}`);
  if (site === "cross-site" || !origin || !allowed.has(origin)) {
    return json({ error: "This request has to come from Our Baby itself." }, 403);
  }
  return null;
}

/** A small JSON object body, or the error to send back. */
export async function readJson(req: Request): Promise<Record<string, unknown> | Response> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return json({ error: "Send JSON." }, 415);
  }
  const text = await req.text();
  if (text.length > 8192) return json({ error: "That's too much data." }, 413);
  try {
    const v: unknown = JSON.parse(text);
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {}
  return json({ error: "That isn't a JSON object." }, 400);
}

/** The raw body, stopped as soon as it passes `max` bytes (Content-Length isn't trusted). */
export async function readBytes(req: Request, max: number): Promise<Uint8Array | null> {
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export const str = (v: unknown) => (typeof v === "string" ? v : "");

/** "iPhone · Safari", "Mac · Chrome", "iPhone · Home Screen app". */
export function deviceLabel(ua: string | null): string {
  if (!ua) return "Unknown device";
  const ios = /iPhone|iPad|iPod/.test(ua);
  const os = /iPad/.test(ua)
    ? "iPad"
    : /iPhone|iPod/.test(ua)
      ? "iPhone"
      : /Android/.test(ua)
        ? /Mobile/.test(ua)
          ? "Android phone"
          : "Android tablet"
        : /Macintosh|Mac OS X/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows PC"
            : /CrOS/.test(ua)
              ? "Chromebook"
              : /Linux/.test(ua)
                ? "Linux"
                : "Device";
  const browser = /Edg(e|iOS|A)?\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\/|FxiOS/.test(ua)
        ? "Firefox"
        : /CriOS|Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : ios
              ? "Home Screen app"
              : "Browser";
  return `${os} · ${browser}`;
}

export async function setSessionCookie(req: Request, token: string, keep: boolean) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isHttps(req),
    priority: "high",
    // Without "keep me signed in" the cookie ends with the browser (and the server ends it after 12 idle hours).
    ...(keep ? { maxAge: Math.floor(SESSION_TTL.keep / 1000) } : {}),
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function sessionToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

export interface Who {
  user: User;
  device: Device;
  token: string;
}

/** The signed-in person (at least `min`), or the 401/403 to send back. A dead cookie is removed. */
export async function requireUser(min: Role = "viewer"): Promise<Who | Response> {
  const token = await sessionToken();
  const who = token ? auth().session(token) : null;
  if (!token || !who) {
    if (token) await clearSessionCookie();
    return json({ error: "Sign in first." }, 401);
  }
  if (!atLeast(who.user.role, min)) return json({ error: "Only a parent can do that." }, 403);
  return { ...who, token };
}

export function meOf(who: Who): Me {
  const u = who.user;
  const photos = auth().photoVersions();
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    relation: u.relation,
    role: u.role,
    displayName: displayName(u),
    deviceId: who.device.id,
    baby: babyName(),
    photo: photos.users[u.id] ?? null,
    babyPhoto: photos.baby,
  };
}
