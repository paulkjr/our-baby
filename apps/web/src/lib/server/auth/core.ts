// Accounts, sign-in sessions, invite links, sign-in limits and the audit log.
//
// Plain Node (node:sqlite + node:crypto) with no Next.js imports and no local
// imports, so `scripts/invite-parent.mjs` can load this file directly.
//
// Security notes:
// - Passwords are hashed with scrypt (salted, timing-safe compare). Unknown
//   emails are checked against a dummy hash, so they take as long as a wrong
//   password and the answer is the same.
// - Session and invite tokens are 32 random bytes. Only their SHA-256 is stored.
// - Invites work once, expire after 48 hours and can be cancelled. Using one is a
//   single conditional UPDATE inside a transaction, so two tabs can't both use it.
// - Failed sign-ins are counted per account and per address before the password
//   is checked (so parallel guesses count too), with a lock-out that doubles each
//   time. The account lock is capped at 15 minutes so a stranger can't lock a
//   parent out for long.
// - Passkeys (Face ID / fingerprint sign-in) keep only the public key. The checks
//   themselves live in passkeys.ts; this file stores them and starts the session.

import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";

export type Role = "parent" | "caregiver" | "viewer";
export const ROLES: readonly Role[] = ["parent", "caregiver", "viewer"];
const RANK: Record<Role, number> = { viewer: 0, caregiver: 1, parent: 2 };
export const atLeast = (role: Role, min: Role) => RANK[role] >= RANK[min];
export const isRole = (v: unknown): v is Role => typeof v === "string" && (ROLES as readonly string[]).includes(v);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const PASSWORD_MIN = 10;
const PASSWORD_MAX = 256;
const NAME_MAX = 40;
const RELATION_MAX = 30;
const EMAIL_MAX = 254;
const DEVICE_MAX = 80;
const OPEN_INVITES_MAX = 20;

export const INVITE_TTL = 48 * HOUR;
/** "Keep me signed in" lasts 60 days from the last visit; otherwise 12 hours. */
export const SESSION_TTL = { keep: 60 * DAY, short: 12 * HOUR } as const;
/** How often a session's "last seen" (and its sliding expiry) is written. */
const SEEN_EVERY = 5 * MINUTE;

/** Free tries, then a lock that starts at `base` and doubles up to `cap`. Counts are forgotten after a quiet day. */
interface Limit {
  free: number;
  base: number;
  cap: number;
}
export const LIMITS = {
  account: { free: 5, base: MINUTE, cap: 15 * MINUTE },
  address: { free: 20, base: MINUTE, cap: 30 * MINUTE },
  invite: { free: 10, base: MINUTE, cap: 30 * MINUTE },
} satisfies Record<string, Limit>;
const FORGET = DAY;

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const COMMON = new Set([
  "1234567890",
  "0123456789",
  "12345678910",
  "password12",
  "password123",
  "password1234",
  "qwertyuiop",
  "iloveyou12",
  "iloveyou123",
  "abcdefghij",
  "ourbaby123",
]);

export interface User {
  id: string;
  email: string;
  name: string;
  /** What they are to the baby ("Abuela", "Dad"); shown on their entries. */
  relation: string;
  role: Role;
  createdAt: number;
}

export interface Device {
  id: string;
  userId: string;
  device: string;
  keep: boolean;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
}

export interface PendingInvite {
  id: string;
  kind: "join" | "reset";
  role: Role | null;
  /** Reset links: whose password it resets. */
  userId: string | null;
  forName: string | null;
  createdBy: string | null;
  byName: string | null;
  createdAt: number;
  expiresAt: number;
}

export type InvitePeek =
  | { state: "ok"; kind: "join"; role: Role; invitedBy: string | null; expiresAt: number }
  | { state: "ok"; kind: "reset"; name: string; expiresAt: number }
  | { state: "unknown" | "used" | "expired" | "revoked" | "limited" };

export interface AuditEntry {
  id: number;
  at: number;
  action: string;
  actor: string | null;
  target: string | null;
  ip: string | null;
  detail: string | null;
}

export type Failure = { ok: false; status: number; error: string; retryAfter?: number };
export type Done = { ok: true };
export type Signed = { ok: true; token: string; user: User; keep: boolean };

/** A passkey as Settings lists it. */
export interface Passkey {
  id: string;
  device: string;
  createdAt: number;
  lastUsedAt: number | null;
}
/** What passkeys.ts needs to check a sign-in. */
export interface PasskeyKey {
  id: string;
  userId: string;
  publicKey: Uint8Array<ArrayBuffer>;
  counter: number;
  transports: string[];
}
/** The most passkeys one person keeps (one per phone, tablet or computer). */
export const PASSKEYS_MAX = 10;

export interface AuthOptions {
  /** SQLite file, or ":memory:" for tests. */
  path: string;
  now?: () => number;
  /** scrypt cost (N). Tests lower it; real accounts always use the default. */
  cost?: number;
}

/** The name shown on someone's entries: the relation for family ("Abuela"), the name for parents. */
export const displayName = (u: Pick<User, "role" | "name" | "relation">) =>
  u.role !== "parent" && u.relation ? u.relation : u.name;

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
const newId = (prefix = "") => prefix + randomBytes(12).toString("base64url");

export const normEmail = (s: string) => s.trim().toLowerCase();
/** Control, zero-width and text-direction characters: never wanted in a name. */
const INVISIBLE = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]", "g");
const clean = (s: string) =>
  s
    .replace(INVISIBLE, "")
    .replace(/\s+/g, " ")
    .trim();

/** Why a password can't be used, or null when it's fine. */
export function passwordProblem(pw: string, email?: string): string | null {
  if ([...pw].length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (pw.length > PASSWORD_MAX) return "That password is too long.";
  const lower = pw.trim().toLowerCase();
  if (email && lower === normEmail(email)) return "Don't use your email as the password.";
  if (/^(.)\1+$/.test(pw) || COMMON.has(lower)) return "That one is too easy to guess. Try a short sentence.";
  return null;
}

function derive(pw: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(pw.normalize("NFKC"), salt, 64, { N: n, r, p, maxmem: 256 * n * r + 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  relation: string;
  role: Role;
  pw_hash: string;
  created_at: number;
}

interface InviteRow {
  id: string;
  token_hash: string;
  kind: "join" | "reset";
  role: Role | null;
  user_id: string | null;
  created_by: string | null;
  created_at: number;
  expires_at: number;
  used_at: number | null;
  revoked_at: number | null;
}

const MIGRATIONS = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    relation TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL CHECK (role IN ('parent', 'caregiver', 'viewer')),
    pw_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    invited_by TEXT
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device TEXT NOT NULL,
    keep INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX sessions_user ON sessions(user_id);
  CREATE TABLE invites (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('join', 'reset')),
    role TEXT CHECK (role IN ('parent', 'caregiver', 'viewer')),
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    created_by TEXT,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    used_by TEXT,
    revoked_at INTEGER
  );
  CREATE TABLE attempts (
    key TEXT PRIMARY KEY,
    fails INTEGER NOT NULL,
    last_at INTEGER NOT NULL,
    locked_until INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    action TEXT NOT NULL,
    actor TEXT,
    target TEXT,
    ip TEXT,
    detail TEXT
  );
  `,
  // Profile pictures: "baby" and "user:<id>". Kept apart from users so the
  // picture bytes never load with a session check.
  `
  CREATE TABLE photos (
    key TEXT PRIMARY KEY,
    version TEXT NOT NULL,
    data BLOB NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by TEXT
  );
  `,
  // The shared log (lib/server/log.ts): entries, calendar plans, the baby's details and the
  // names of people from before accounts. Every write takes the next seq, so a phone asks
  // for "everything after N". The epoch changes only with a new database.
  `
  CREATE TABLE log (
    kind TEXT NOT NULL CHECK (kind IN ('event', 'item', 'baby', 'person')),
    id TEXT NOT NULL,
    data TEXT NOT NULL,
    version INTEGER NOT NULL,
    created_by TEXT,
    seq INTEGER NOT NULL,
    PRIMARY KEY (kind, id)
  );
  CREATE INDEX log_seq ON log(seq);
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  INSERT INTO meta (key, value) VALUES ('log_epoch', lower(hex(randomblob(8))));
  `,
  // Passkeys: Face ID / fingerprint sign-in. id is the credential id (base64url);
  // only the public key is kept. Removing a person removes theirs.
  `
  CREATE TABLE passkeys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    public_key BLOB NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    transports TEXT NOT NULL DEFAULT '',
    device TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_used_at INTEGER
  );
  CREATE INDEX passkeys_user ON passkeys(user_id);
  `,
];

/** The largest picture the server keeps. The app sends a 512 px JPEG, well under this. */
export const PHOTO_MAX = 1024 * 1024;
export type PhotoTarget = { kind: "baby" } | { kind: "user"; id: string };
const photoKey = (t: PhotoTarget) => (t.kind === "baby" ? "baby" : `user:${t.id}`);
const isJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

export type Auth = ReturnType<typeof createAuth>;

export function createAuth(opts: AuthOptions) {
  const now = opts.now ?? Date.now;
  const cost = opts.cost ?? 2 ** 15;
  const memory = opts.path === ":memory:";
  if (!memory) mkdirSync(dirname(opts.path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(opts.path);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  if (!memory) db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");

  const version = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }

  const statements = new Map<string, StatementSync>();
  const q = (sql: string) => {
    let s = statements.get(sql);
    if (!s) statements.set(sql, (s = db.prepare(sql)));
    return s;
  };

  function tx<T>(fn: () => T): T {
    db.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      db.exec("COMMIT");
      return out;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }

  // ---- audit -------------------------------------------------------------

  function log(action: string, f: { actor?: string | null; target?: string | null; ip?: string | null; detail?: string | null } = {}) {
    q("INSERT INTO audit (at, action, actor, target, ip, detail) VALUES (?, ?, ?, ?, ?, ?)").run(
      now(),
      action,
      f.actor ?? null,
      f.target ?? null,
      f.ip ?? null,
      f.detail ?? null,
    );
  }

  // ---- passwords -----------------------------------------------------------

  async function hashPassword(pw: string): Promise<string> {
    const salt = randomBytes(16);
    const key = await derive(pw, salt, cost, 8, 1);
    return `scrypt$${cost}$8$1$${salt.toString("base64url")}$${key.toString("base64url")}`;
  }

  async function verifyPassword(pw: string, stored: string): Promise<boolean> {
    const [alg, n, r, p, salt, hash] = stored.split("$");
    if (alg !== "scrypt" || !salt || !hash) return false;
    const want = Buffer.from(hash, "base64url");
    const got = await derive(pw, Buffer.from(salt, "base64url"), Number(n), Number(r), Number(p));
    return got.length === want.length && timingSafeEqual(got, want);
  }

  let dummy: Promise<string> | null = null;
  const dummyHash = () => (dummy ??= hashPassword(newToken()));

  // ---- limits ----------------------------------------------------------------

  function lockedUntil(key: string): number {
    const row = q("SELECT locked_until FROM attempts WHERE key = ?").get(key) as { locked_until: number } | undefined;
    return row && row.locked_until > now() ? row.locked_until : 0;
  }

  function fail(key: string, limit: Limit) {
    const t = now();
    const row = q("SELECT fails, last_at FROM attempts WHERE key = ?").get(key) as { fails: number; last_at: number } | undefined;
    const fails = row && t - row.last_at < FORGET ? row.fails + 1 : 1;
    const locked = fails >= limit.free ? t + Math.min(limit.cap, limit.base * 2 ** (fails - limit.free)) : 0;
    q(
      "INSERT INTO attempts (key, fails, last_at, locked_until) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET fails = excluded.fails, last_at = excluded.last_at, locked_until = excluded.locked_until",
    ).run(key, fails, t, locked);
  }

  const clear = (key: string) => q("DELETE FROM attempts WHERE key = ?").run(key);

  function tooMany(ms: number): Failure {
    const minutes = Math.max(1, Math.ceil(ms / MINUTE));
    return {
      ok: false,
      status: 429,
      error: minutes === 1 ? "Too many tries. Wait a minute and try again." : `Too many tries. Wait ${minutes} minutes and try again.`,
      retryAfter: Math.ceil(ms / 1000),
    };
  }

  const accountKey = (email: string) => `acct:${sha(email).slice(0, 32)}`;
  const addressKey = (ip: string) => `ip:${ip}`;
  const inviteKey = (ip: string) => `inv:${ip}`;

  // ---- users -------------------------------------------------------------------

  const toUser = (r: UserRow): User => ({
    id: r.id,
    email: r.email,
    name: r.name,
    relation: r.relation,
    role: r.role,
    createdAt: r.created_at,
  });
  const userRow = (id: string) => q("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
  const userRowByEmail = (email: string) => q("SELECT * FROM users WHERE email = ?").get(email) as UserRow | undefined;
  const parentCount = () => (q("SELECT COUNT(*) AS n FROM users WHERE role = 'parent'").get() as { n: number }).n;
  const isParent = (id: string | null) => !!id && userRow(id)?.role === "parent";

  const forbidden: Failure = { ok: false, status: 403, error: "Only a parent can do that." };
  const notFound = (what: string): Failure => ({ ok: false, status: 404, error: `That ${what} doesn't exist any more.` });

  function listUsers(): User[] {
    return (q("SELECT * FROM users ORDER BY CASE role WHEN 'parent' THEN 0 WHEN 'caregiver' THEN 1 ELSE 2 END, created_at").all() as unknown as UserRow[]).map(toUser);
  }

  function setRole(actorId: string, targetId: string, role: Role, ip?: string): Done | Failure {
    if (!isParent(actorId)) return forbidden;
    if (!isRole(role)) return { ok: false, status: 400, error: "Pick a role." };
    const target = userRow(targetId);
    if (!target) return notFound("person");
    if (target.role === role) return { ok: true };
    if (target.role === "parent" && parentCount() <= 1) {
      return { ok: false, status: 409, error: "There has to be at least one parent." };
    }
    q("UPDATE users SET role = ? WHERE id = ?").run(role, targetId);
    log("role-changed", { actor: actorId, target: targetId, ip, detail: `${target.role} → ${role}` });
    return { ok: true };
  }

  function removeUser(actorId: string, targetId: string, ip?: string): Done | Failure {
    if (!isParent(actorId)) return forbidden;
    if (actorId === targetId) return { ok: false, status: 409, error: "You can't remove yourself." };
    const target = userRow(targetId);
    if (!target) return notFound("person");
    if (target.role === "parent" && parentCount() <= 1) {
      return { ok: false, status: 409, error: "There has to be at least one parent." };
    }
    tx(() => {
      q("UPDATE invites SET revoked_at = ? WHERE created_by = ? AND used_at IS NULL AND revoked_at IS NULL").run(now(), targetId);
      q("DELETE FROM photos WHERE key = ?").run(photoKey({ kind: "user", id: targetId }));
      q("DELETE FROM users WHERE id = ?").run(targetId);
    });
    log("member-removed", { actor: actorId, target: targetId, ip, detail: `${target.name} (${target.role})` });
    return { ok: true };
  }

  // ---- sessions ------------------------------------------------------------------

  const ttl = (keep: boolean) => (keep ? SESSION_TTL.keep : SESSION_TTL.short);

  function startSession(userId: string, keep: boolean, device: string): string {
    const token = newToken();
    const t = now();
    q(
      "INSERT INTO sessions (token_hash, id, user_id, device, keep, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(sha(token), newId("d_"), userId, clean(device).slice(0, DEVICE_MAX) || "Unknown device", keep ? 1 : 0, t, t, t + ttl(keep));
    return token;
  }

  interface SessionRow {
    token_hash: string;
    id: string;
    user_id: string;
    device: string;
    keep: number;
    created_at: number;
    last_seen_at: number;
    expires_at: number;
  }
  const toDevice = (r: SessionRow): Device => ({
    id: r.id,
    userId: r.user_id,
    device: r.device,
    keep: r.keep === 1,
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
    expiresAt: r.expires_at,
  });

  /** The signed-in person for a cookie token, or null. Slides the expiry forward on use. */
  function session(token: string | undefined | null): { user: User; device: Device } | null {
    if (!token || !TOKEN_RE.test(token)) return null;
    const hash = sha(token);
    const row = q("SELECT * FROM sessions WHERE token_hash = ?").get(hash) as SessionRow | undefined;
    if (!row) return null;
    const t = now();
    if (row.expires_at <= t) {
      q("DELETE FROM sessions WHERE token_hash = ?").run(hash);
      return null;
    }
    const user = userRow(row.user_id);
    if (!user) return null;
    if (t - row.last_seen_at >= SEEN_EVERY) {
      row.last_seen_at = t;
      row.expires_at = t + ttl(row.keep === 1);
      q("UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?").run(row.last_seen_at, row.expires_at, hash);
    }
    return { user: toUser(user), device: toDevice(row) };
  }

  function signOut(token: string | undefined | null, ip?: string) {
    if (!token || !TOKEN_RE.test(token)) return;
    const row = q("SELECT user_id FROM sessions WHERE token_hash = ?").get(sha(token)) as { user_id: string } | undefined;
    if (!row) return;
    q("DELETE FROM sessions WHERE token_hash = ?").run(sha(token));
    log("sign-out", { actor: row.user_id, ip });
  }

  function listDevices(userId?: string): Device[] {
    const t = now();
    const rows = (
      userId
        ? q("SELECT * FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_seen_at DESC").all(userId, t)
        : q("SELECT * FROM sessions WHERE expires_at > ? ORDER BY last_seen_at DESC").all(t)
    ) as unknown as SessionRow[];
    return rows.map(toDevice);
  }

  /** Signs out one device. Anyone may sign out their own; a parent may sign out anyone's. */
  function endDevice(actorId: string, deviceId: string, ip?: string): Done | Failure {
    const row = q("SELECT user_id, device FROM sessions WHERE id = ?").get(deviceId) as { user_id: string; device: string } | undefined;
    if (!row) return notFound("device");
    if (row.user_id !== actorId && !isParent(actorId)) return forbidden;
    q("DELETE FROM sessions WHERE id = ?").run(deviceId);
    log("device-signed-out", { actor: actorId, target: row.user_id, ip, detail: row.device });
    return { ok: true };
  }

  // ---- sign in -------------------------------------------------------------------

  async function signIn(input: { email: string; password: string; keep: boolean; ip: string; device: string }): Promise<Signed | Failure> {
    const email = normEmail(String(input.email ?? ""));
    const password = String(input.password ?? "");
    const acct = accountKey(email);
    const addr = addressKey(input.ip);
    const until = Math.max(lockedUntil(acct), lockedUntil(addr));
    if (until) {
      log("sign-in-blocked", { ip: input.ip });
      return tooMany(until - now());
    }
    // Count the try before the slow check, so a burst of parallel guesses is counted too.
    fail(acct, LIMITS.account);
    fail(addr, LIMITS.address);
    const row = email.length <= EMAIL_MAX ? userRowByEmail(email) : undefined;
    const tooLong = password.length > PASSWORD_MAX;
    const match = await verifyPassword(tooLong ? "" : password, row?.pw_hash ?? (await dummyHash()));
    if (!row || !match || tooLong) {
      log("sign-in-failed", { target: row?.id ?? null, ip: input.ip, detail: row ? null : "unknown email" });
      return { ok: false, status: 401, error: "That email and password don't match." };
    }
    clear(acct);
    clear(addr);
    purge();
    const token = startSession(row.id, input.keep, input.device);
    log("sign-in", { actor: row.id, ip: input.ip, detail: input.device });
    return { ok: true, token, user: toUser(row), keep: input.keep };
  }

  // ---- passkeys -------------------------------------------------------------------

  /** Asks for the password again before something lasting (adding a passkey). Same limits as sign-in. */
  async function confirmPassword(userId: string, password: string): Promise<Done | Failure> {
    const row = userRow(userId);
    if (!row) return notFound("person");
    const acct = accountKey(row.email);
    const until = lockedUntil(acct);
    if (until) return tooMany(until - now());
    fail(acct, LIMITS.account);
    if (!(await verifyPassword(String(password ?? "").slice(0, PASSWORD_MAX + 1), row.pw_hash))) {
      return { ok: false, status: 400, error: "That password isn't right." };
    }
    clear(acct);
    return { ok: true };
  }

  interface PasskeyRow {
    id: string;
    user_id: string;
    public_key: Uint8Array;
    counter: number;
    transports: string;
    device: string;
    created_at: number;
    last_used_at: number | null;
  }

  function listPasskeys(userId: string): Passkey[] {
    const rows = q("SELECT id, device, created_at, last_used_at FROM passkeys WHERE user_id = ? ORDER BY created_at").all(userId) as unknown as PasskeyRow[];
    return rows.map((r) => ({ id: r.id, device: r.device, createdAt: r.created_at, lastUsedAt: r.last_used_at }));
  }

  function getPasskey(id: string): PasskeyKey | null {
    const r = q("SELECT * FROM passkeys WHERE id = ?").get(String(id).slice(0, 1024)) as PasskeyRow | undefined;
    if (!r) return null;
    return {
      id: r.id,
      userId: r.user_id,
      publicKey: new Uint8Array(r.public_key),
      counter: r.counter,
      transports: r.transports ? r.transports.split(",") : [],
    };
  }

  /** The ids a phone shouldn't make a second passkey for. */
  const passkeyIds = (userId: string) =>
    (q("SELECT id, transports FROM passkeys WHERE user_id = ?").all(userId) as unknown as PasskeyRow[]).map((r) => ({
      id: r.id,
      transports: r.transports ? r.transports.split(",") : undefined,
    }));

  function addPasskey(
    userId: string,
    key: { id: string; publicKey: Uint8Array; counter: number; transports: string[]; device: string },
    ip?: string,
  ): Done | Failure {
    if (!userRow(userId)) return notFound("person");
    const id = String(key.id);
    if (!id || id.length > 1024) return { ok: false, status: 400, error: "That passkey can't be used." };
    if (q("SELECT 1 FROM passkeys WHERE id = ?").get(id)) return { ok: false, status: 409, error: "That passkey is already set up." };
    if (passkeyIds(userId).length >= PASSKEYS_MAX) {
      return { ok: false, status: 409, error: `You already have ${PASSKEYS_MAX} sign-ins set up. Remove one first.` };
    }
    const device = clean(key.device).slice(0, DEVICE_MAX) || "Unknown device";
    const transports = key.transports.filter((t) => /^[a-z-]{1,20}$/.test(t)).join(",");
    q("INSERT INTO passkeys (id, user_id, public_key, counter, transports, device, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
      id,
      userId,
      key.publicKey,
      Math.max(0, Math.floor(key.counter) || 0),
      transports,
      device,
      now(),
    );
    log("passkey-added", { actor: userId, ip, detail: device });
    return { ok: true };
  }

  /** Anyone may remove their own passkeys. */
  function removePasskey(actorId: string, id: string, ip?: string): Done | Failure {
    const row = q("SELECT user_id, device FROM passkeys WHERE id = ?").get(String(id).slice(0, 1024)) as { user_id: string; device: string } | undefined;
    if (!row || row.user_id !== actorId) return notFound("sign-in");
    q("DELETE FROM passkeys WHERE id = ?").run(id);
    log("passkey-removed", { actor: actorId, ip, detail: row.device });
    return { ok: true };
  }

  /** How long this address must wait after too many failed passkey sign-ins (0 = may try). */
  const passkeyWait = (ip: string) => Math.max(0, lockedUntil(addressKey(ip)) - now());

  function passkeyFailed(ip: string, detail: string) {
    fail(addressKey(ip), LIMITS.address);
    log("sign-in-failed", { ip, detail: `passkey: ${detail}` });
  }

  /** A passkey that passkeys.ts has checked: note its use and start the session. */
  function passkeySignIn(input: { id: string; counter: number; keep: boolean; ip: string; device: string }): Signed | Failure {
    const key = getPasskey(input.id);
    const row = key ? userRow(key.userId) : undefined;
    if (!key || !row) return { ok: false, status: 401, error: "That sign-in isn't set up any more." };
    q("UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?").run(Math.max(0, Math.floor(input.counter) || 0), now(), key.id);
    clear(addressKey(input.ip));
    clear(accountKey(row.email));
    purge();
    const token = startSession(row.id, input.keep, input.device);
    log("sign-in", { actor: row.id, ip: input.ip, detail: `${input.device} · passkey` });
    return { ok: true, token, user: toUser(row), keep: input.keep };
  }

  async function changePassword(userId: string, keepDeviceId: string, current: string, next: string, ip?: string): Promise<Done | Failure> {
    const row = userRow(userId);
    if (!row) return notFound("person");
    const acct = accountKey(row.email);
    const until = lockedUntil(acct);
    if (until) return tooMany(until - now());
    fail(acct, LIMITS.account);
    if (!(await verifyPassword(String(current ?? "").slice(0, PASSWORD_MAX + 1), row.pw_hash))) {
      return { ok: false, status: 400, error: "Your current password isn't right." };
    }
    clear(acct);
    const problem = passwordProblem(String(next ?? ""), row.email);
    if (problem) return { ok: false, status: 400, error: problem };
    const hash = await hashPassword(next);
    tx(() => {
      q("UPDATE users SET pw_hash = ? WHERE id = ?").run(hash, userId);
      q("DELETE FROM sessions WHERE user_id = ? AND id != ?").run(userId, keepDeviceId);
    });
    log("password-changed", { actor: userId, ip });
    return { ok: true };
  }

  // ---- invites ---------------------------------------------------------------------

  const openInviteCount = () =>
    (q("SELECT COUNT(*) AS n FROM invites WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > ?").get(now()) as { n: number }).n;

  function insertInvite(kind: "join" | "reset", role: Role | null, userId: string | null, createdBy: string | null) {
    const token = newToken();
    const t = now();
    const id = newId("i_");
    q("INSERT INTO invites (id, token_hash, kind, role, user_id, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
      id,
      sha(token),
      kind,
      role,
      userId,
      createdBy,
      t,
      t + INVITE_TTL,
    );
    return { token, id, expiresAt: t + INVITE_TTL };
  }

  /** A one-time link to join. `actorId` null = the setup script on the server itself. */
  function createInvite(actorId: string | null, role: Role, ip?: string): { ok: true; token: string; id: string; expiresAt: number } | Failure {
    if (actorId !== null && !isParent(actorId)) return forbidden;
    if (!isRole(role)) return { ok: false, status: 400, error: "Pick a role." };
    if (openInviteCount() >= OPEN_INVITES_MAX) return { ok: false, status: 429, error: "Too many open invites. Cancel some first." };
    const out = insertInvite("join", role, null, actorId);
    log("invite-created", { actor: actorId ?? "setup", target: out.id, ip, detail: role });
    return { ok: true, ...out };
  }

  /** A one-time link that lets someone choose a new password (there is no email service). */
  function createResetLink(actorId: string | null, userId: string, ip?: string): { ok: true; token: string; id: string; expiresAt: number } | Failure {
    if (actorId !== null && !isParent(actorId)) return forbidden;
    if (!userRow(userId)) return notFound("person");
    q("UPDATE invites SET revoked_at = ? WHERE kind = 'reset' AND user_id = ? AND used_at IS NULL AND revoked_at IS NULL").run(now(), userId);
    const out = insertInvite("reset", null, userId, actorId);
    log("reset-link-created", { actor: actorId ?? "setup", target: userId, ip });
    return { ok: true, ...out };
  }

  function listInvites(): PendingInvite[] {
    const rows = q(
      `SELECT i.*, c.name AS by_name, c.relation AS by_relation, c.role AS by_role,
              u.name AS for_name, u.relation AS for_relation, u.role AS for_role FROM invites i
       LEFT JOIN users c ON c.id = i.created_by
       LEFT JOIN users u ON u.id = i.user_id
       WHERE i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ?
       ORDER BY i.created_at DESC`,
    ).all(now()) as unknown as (InviteRow & {
      by_name: string | null;
      by_relation: string | null;
      by_role: Role | null;
      for_name: string | null;
      for_relation: string | null;
      for_role: Role | null;
    })[];
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      role: r.role,
      userId: r.user_id,
      forName: r.for_name && r.for_role ? displayName({ name: r.for_name, relation: r.for_relation ?? "", role: r.for_role }) : null,
      createdBy: r.created_by,
      byName: r.by_name && r.by_role ? displayName({ name: r.by_name, relation: r.by_relation ?? "", role: r.by_role }) : null,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
    }));
  }

  function revokeInvite(actorId: string, id: string, ip?: string): Done | Failure {
    if (!isParent(actorId)) return forbidden;
    const res = q("UPDATE invites SET revoked_at = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL").run(now(), id);
    if (res.changes !== 1) return notFound("invite");
    log("invite-cancelled", { actor: actorId, target: id, ip });
    return { ok: true };
  }

  function inviteState(row: InviteRow | undefined): "ok" | "unknown" | "used" | "expired" | "revoked" {
    if (!row) return "unknown";
    if (row.revoked_at !== null) return "revoked";
    if (row.used_at !== null) return "used";
    if (row.expires_at <= now()) return "expired";
    return "ok";
  }

  const inviteByToken = (token: string) =>
    TOKEN_RE.test(token) ? (q("SELECT * FROM invites WHERE token_hash = ?").get(sha(token)) as InviteRow | undefined) : undefined;

  /** What an invite link is for, without using it. */
  function peekInvite(token: string, ip: string): InvitePeek {
    if (lockedUntil(inviteKey(ip))) return { state: "limited" };
    const row = inviteByToken(String(token ?? ""));
    const state = inviteState(row);
    if (state === "unknown") fail(inviteKey(ip), LIMITS.invite);
    if (state !== "ok" || !row) return { state: state === "ok" ? "unknown" : state };
    if (row.kind === "reset") {
      const u = row.user_id ? userRow(row.user_id) : undefined;
      if (!u) return { state: "unknown" };
      return { state: "ok", kind: "reset", name: u.name, expiresAt: row.expires_at };
    }
    const by = row.created_by ? userRow(row.created_by) : undefined;
    return { state: "ok", kind: "join", role: row.role ?? "viewer", invitedBy: by ? displayName(by) : null, expiresAt: row.expires_at };
  }

  const STATE_ERROR = {
    unknown: { status: 404, error: "This invite link doesn't work. Ask a parent for a new one." },
    used: { status: 410, error: "This invite link was already used. Ask a parent for a new one." },
    expired: { status: 410, error: "This invite link has expired. Ask a parent for a new one." },
    revoked: { status: 410, error: "This invite link was cancelled. Ask a parent for a new one." },
  } as const;

  /** Uses an invite: creates the account (or sets the new password) and signs in. */
  async function acceptInvite(
    token: string,
    input: { name?: string; email?: string; relation?: string; password?: string; keep?: boolean },
    ctx: { ip: string; device: string },
  ): Promise<Signed | Failure> {
    const until = lockedUntil(inviteKey(ctx.ip));
    if (until) return tooMany(until - now());
    const row = inviteByToken(String(token ?? ""));
    const state = inviteState(row);
    if (state !== "ok" || !row) {
      if (state === "unknown") fail(inviteKey(ctx.ip), LIMITS.invite);
      return { ok: false, ...STATE_ERROR[state === "ok" ? "unknown" : state] };
    }
    const keep = input.keep !== false;
    const password = String(input.password ?? "");

    if (row.kind === "reset") {
      const u = row.user_id ? userRow(row.user_id) : undefined;
      if (!u) return { ok: false, ...STATE_ERROR.unknown };
      const problem = passwordProblem(password, u.email);
      if (problem) return { ok: false, status: 400, error: problem };
      const hash = await hashPassword(password);
      const used = tx(() => {
        const res = q("UPDATE invites SET used_at = ?, used_by = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?").run(
          now(),
          u.id,
          row.id,
          now(),
        );
        if (res.changes !== 1) return false;
        q("UPDATE users SET pw_hash = ? WHERE id = ?").run(hash, u.id);
        q("DELETE FROM sessions WHERE user_id = ?").run(u.id);
        // A reset often means a lost phone: its Face ID sign-in goes too.
        q("DELETE FROM passkeys WHERE user_id = ?").run(u.id);
        return true;
      });
      if (!used) return { ok: false, ...STATE_ERROR.used };
      clear(accountKey(u.email));
      log("password-reset", { actor: u.id, target: row.id, ip: ctx.ip });
      const fresh = startSession(u.id, keep, ctx.device);
      return { ok: true, token: fresh, user: toUser({ ...u, pw_hash: hash }), keep };
    }

    const name = clean(String(input.name ?? "")).slice(0, NAME_MAX + 1);
    const relation = clean(String(input.relation ?? "")).slice(0, RELATION_MAX + 1);
    const email = normEmail(String(input.email ?? ""));
    if (!relation) return { ok: false, status: 400, error: "Pick who you are to the baby." };
    if (relation.length > RELATION_MAX) return { ok: false, status: 400, error: "Keep that a bit shorter." };
    if (!name) return { ok: false, status: 400, error: "Add your name." };
    if (name.length > NAME_MAX) return { ok: false, status: 400, error: "That name is too long." };
    if (email.length > EMAIL_MAX || !EMAIL_RE.test(email)) return { ok: false, status: 400, error: "That email doesn't look right." };
    const problem = passwordProblem(password, email);
    if (problem) return { ok: false, status: 400, error: problem };
    const taken: Failure = { ok: false, status: 409, error: "That email already has an account. Sign in instead." };
    if (userRowByEmail(email)) return taken;

    const hash = await hashPassword(password);
    const id = newId("u_");
    const role = row.role ?? "viewer";
    // One transaction, and nothing changes unless every check passes, so an invite can't be used twice.
    const result = tx((): "ok" | "used" | "taken" => {
      if (userRowByEmail(email)) return "taken";
      const res = q("UPDATE invites SET used_at = ?, used_by = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?").run(
        now(),
        id,
        row.id,
        now(),
      );
      if (res.changes !== 1) return "used";
      q("INSERT INTO users (id, email, name, relation, role, pw_hash, created_at, invited_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
        id,
        email,
        name,
        relation,
        role,
        hash,
        now(),
        row.created_by,
      );
      return "ok";
    });
    if (result === "taken") return taken;
    if (result === "used") return { ok: false, ...STATE_ERROR.used };
    log("invite-accepted", { actor: id, target: row.id, ip: ctx.ip, detail: `${name} · ${relation} · ${role}` });
    const fresh = startSession(id, keep, ctx.device);
    return { ok: true, token: fresh, user: toUser(userRow(id)!), keep };
  }

  // ---- photos --------------------------------------------------------------------------

  /** Your own picture: anyone. Someone else's, or the baby's: a parent. */
  function mayChangePhoto(actorId: string, target: PhotoTarget): Failure | null {
    const actor = userRow(actorId);
    if (!actor) return { ok: false, status: 401, error: "Sign in again." };
    if (target.kind === "user") {
      if (!userRow(target.id)) return notFound("person");
      if (target.id === actorId) return null;
    }
    return actor.role === "parent" ? null : forbidden;
  }

  function setPhoto(actorId: string, target: PhotoTarget, bytes: Uint8Array, ip?: string): (Done & { version: string }) | Failure {
    const denied = mayChangePhoto(actorId, target);
    if (denied) return denied;
    if (bytes.length > PHOTO_MAX) return { ok: false, status: 413, error: "That picture is too big." };
    if (!isJpeg(bytes)) return { ok: false, status: 415, error: "That isn't a picture the app can use." };
    const key = photoKey(target);
    // A fresh random version on every save, so a cached old picture is never shown again.
    const version = randomBytes(6).toString("base64url");
    q(
      "INSERT INTO photos (key, version, data, updated_at, updated_by) VALUES (?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET version = excluded.version, data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by",
    ).run(key, version, bytes, now(), actorId);
    log("photo-changed", { actor: actorId, target: key, ip });
    return { ok: true, version };
  }

  function removePhoto(actorId: string, target: PhotoTarget, ip?: string): Done | Failure {
    const denied = mayChangePhoto(actorId, target);
    if (denied) return denied;
    const key = photoKey(target);
    if (q("DELETE FROM photos WHERE key = ?").run(key).changes) log("photo-removed", { actor: actorId, target: key, ip });
    return { ok: true };
  }

  function getPhoto(target: PhotoTarget): { data: Uint8Array; version: string } | null {
    const row = q("SELECT data, version FROM photos WHERE key = ?").get(photoKey(target)) as { data: Uint8Array; version: string } | undefined;
    return row ?? null;
  }

  /** Versions only (never the bytes): "baby" and user ids → version. */
  function photoVersions(): { baby: string | null; users: Record<string, string> } {
    const rows = q("SELECT key, version FROM photos").all() as unknown as { key: string; version: string }[];
    const users: Record<string, string> = {};
    let baby: string | null = null;
    for (const r of rows) {
      if (r.key === "baby") baby = r.version;
      else if (r.key.startsWith("user:")) users[r.key.slice(5)] = r.version;
    }
    return { baby, users };
  }

  // ---- housekeeping ----------------------------------------------------------------

  function purge() {
    const t = now();
    q("DELETE FROM sessions WHERE expires_at <= ?").run(t);
    q("DELETE FROM invites WHERE expires_at <= ? AND used_at IS NULL").run(t - 30 * DAY);
    q("DELETE FROM attempts WHERE last_at <= ? AND locked_until <= ?").run(t - FORGET, t);
  }

  function recentAudit(limit = 100): AuditEntry[] {
    return q("SELECT * FROM audit ORDER BY id DESC LIMIT ?").all(Math.max(1, Math.min(1000, limit))) as unknown as AuditEntry[];
  }

  return {
    db,
    close: () => db.close(),
    userCount: () => (q("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n,
    parentCount,
    getUser: (id: string) => {
      const r = userRow(id);
      return r ? toUser(r) : null;
    },
    findUserByEmail: (email: string) => {
      const r = userRowByEmail(normEmail(email));
      return r ? toUser(r) : null;
    },
    listUsers,
    setRole,
    removeUser,
    signIn,
    session,
    signOut,
    listDevices,
    endDevice,
    changePassword,
    confirmPassword,
    listPasskeys,
    getPasskey,
    passkeyIds,
    addPasskey,
    removePasskey,
    passkeyWait,
    passkeyFailed,
    passkeySignIn,
    createInvite,
    createResetLink,
    listInvites,
    revokeInvite,
    peekInvite,
    acceptInvite,
    setPhoto,
    removePhoto,
    getPhoto,
    photoVersions,
    purge,
    recentAudit,
  };
}
