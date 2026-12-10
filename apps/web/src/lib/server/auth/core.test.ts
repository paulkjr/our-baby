import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { createAuth, INVITE_TTL, passwordProblem, PHOTO_MAX, SESSION_TTL, type Auth } from "./core";

const MIN = 60_000;
const PW = "correct horse battery";
const ctx = { ip: "1.1.1.1", device: "iPhone · Safari" };

let clock = Date.UTC(2026, 11, 8, 12);
let auth: Auth | null = null;
const make = () => {
  clock = Date.UTC(2026, 11, 8, 12);
  const a = createAuth({ path: ":memory:", now: () => clock, cost: 1024 });
  auth = a;
  return a;
};
afterEach(() => {
  auth?.close();
  auth = null;
});

async function parent(a: Auth, email = "alex@example.com") {
  const inv = a.createInvite(null, "parent");
  if (!inv.ok) throw new Error(inv.error);
  const r = await a.acceptInvite(inv.token, { name: "Alex", relation: "Dad", email, password: PW }, ctx);
  if (!r.ok) throw new Error(r.error);
  return r;
}

async function join(a: Auth, by: string, role: "caregiver" | "viewer" | "parent", email: string, relation = "Abuela") {
  const inv = a.createInvite(by, role);
  if (!inv.ok) throw new Error(inv.error);
  const r = await a.acceptInvite(inv.token, { name: "Maria", relation, email, password: PW }, ctx);
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe("passwords", () => {
  it("needs 10 characters and rejects easy ones", () => {
    expect(passwordProblem("short")).toMatch(/at least 10/);
    expect(passwordProblem("aaaaaaaaaaaa")).toMatch(/easy/);
    expect(passwordProblem("1234567890")).toMatch(/easy/);
    expect(passwordProblem("me@home.com1", "me@home.com1")).toMatch(/email/);
    expect(passwordProblem(PW)).toBeNull();
  });
});

describe("invites", () => {
  it("the setup invite makes the first parent, who is signed in", async () => {
    const a = make();
    const r = await parent(a);
    expect(r.user).toMatchObject({ role: "parent", email: "alex@example.com", relation: "Dad" });
    expect(a.session(r.token)?.user.id).toBe(r.user.id);
  });

  it("stores only a hash of the token", () => {
    const a = make();
    const inv = a.createInvite(null, "parent");
    if (!inv.ok) throw new Error();
    const dump = JSON.stringify(a.db.prepare("SELECT * FROM invites").all());
    expect(dump).not.toContain(inv.token);
  });

  it("works only once", async () => {
    const a = make();
    const inv = a.createInvite(null, "parent");
    if (!inv.ok) throw new Error();
    const first = await a.acceptInvite(inv.token, { name: "Alex", relation: "Dad", email: "a@b.co", password: PW }, ctx);
    const second = await a.acceptInvite(inv.token, { name: "Eve", relation: "Aunt", email: "e@b.co", password: PW }, ctx);
    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, status: 410 });
    expect(a.peekInvite(inv.token, ctx.ip)).toEqual({ state: "used" });
  });

  it("two parallel uses of one invite make only one account", async () => {
    const a = make();
    const inv = a.createInvite(null, "parent");
    if (!inv.ok) throw new Error();
    const results = await Promise.all([
      a.acceptInvite(inv.token, { name: "One", relation: "Dad", email: "one@b.co", password: PW }, ctx),
      a.acceptInvite(inv.token, { name: "Two", relation: "Mom", email: "two@b.co", password: PW }, ctx),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(a.userCount()).toBe(1);
  });

  it("expires after 48 hours", async () => {
    const a = make();
    const inv = a.createInvite(null, "parent");
    if (!inv.ok) throw new Error();
    clock += INVITE_TTL + 1;
    expect(a.peekInvite(inv.token, ctx.ip)).toEqual({ state: "expired" });
    const r = await a.acceptInvite(inv.token, { name: "P", relation: "Dad", email: "a@b.co", password: PW }, ctx);
    expect(r).toMatchObject({ ok: false, status: 410 });
  });

  it("can be cancelled by a parent, not by a caregiver", async () => {
    const a = make();
    const p = await parent(a);
    const g = await join(a, p.user.id, "caregiver", "abuela@example.com");
    expect(a.createInvite(g.user.id, "caregiver")).toMatchObject({ ok: false, status: 403 });
    const inv = a.createInvite(p.user.id, "caregiver");
    if (!inv.ok) throw new Error();
    expect(a.revokeInvite(g.user.id, inv.id)).toMatchObject({ ok: false, status: 403 });
    expect(a.revokeInvite(p.user.id, inv.id)).toEqual({ ok: true });
    expect(a.peekInvite(inv.token, ctx.ip)).toEqual({ state: "revoked" });
    expect(a.listInvites()).toHaveLength(0);
  });

  it("gives the role it was made for and says who sent it", async () => {
    const a = make();
    const p = await parent(a);
    const inv = a.createInvite(p.user.id, "caregiver");
    if (!inv.ok) throw new Error();
    expect(a.peekInvite(inv.token, ctx.ip)).toMatchObject({ state: "ok", kind: "join", role: "caregiver", invitedBy: "Alex" });
    const r = await a.acceptInvite(inv.token, { name: "Maria", relation: "Abuela", email: "Abuela@Example.com ", password: PW }, ctx);
    expect(r).toMatchObject({ ok: true, user: { role: "caregiver", relation: "Abuela", email: "abuela@example.com" } });
  });

  it("checks the form and keeps the invite usable after a mistake", async () => {
    const a = make();
    const inv = a.createInvite(null, "parent");
    if (!inv.ok) throw new Error();
    const base = { name: "Alex", relation: "Dad", email: "a@b.co", password: PW };
    expect(await a.acceptInvite(inv.token, { ...base, password: "short" }, ctx)).toMatchObject({ status: 400 });
    expect(await a.acceptInvite(inv.token, { ...base, relation: "" }, ctx)).toMatchObject({ status: 400 });
    expect(await a.acceptInvite(inv.token, { ...base, email: "nope" }, ctx)).toMatchObject({ status: 400 });
    expect(await a.acceptInvite(inv.token, { ...base, name: String.fromCharCode(0x200b, 0x20, 0x202e) }, ctx)).toMatchObject({ status: 400 });
    expect((await a.acceptInvite(inv.token, base, ctx)).ok).toBe(true);
  });

  it("refuses an email that already has an account", async () => {
    const a = make();
    const p = await parent(a, "alex@example.com");
    const inv = a.createInvite(p.user.id, "viewer");
    if (!inv.ok) throw new Error();
    const r = await a.acceptInvite(inv.token, { name: "X", relation: "Cousin", email: "ALEX@example.com", password: PW }, ctx);
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect(a.peekInvite(inv.token, ctx.ip)).toMatchObject({ state: "ok" });
  });

  it("locks an address that keeps guessing invite links", () => {
    const a = make();
    for (let i = 0; i < 10; i++) a.peekInvite("x".repeat(43), "6.6.6.6");
    expect(a.peekInvite("x".repeat(43), "6.6.6.6")).toEqual({ state: "limited" });
    expect(a.peekInvite("x".repeat(43), "7.7.7.7")).toEqual({ state: "unknown" });
  });
});

describe("sign in", () => {
  it("accepts the right password, any email case", async () => {
    const a = make();
    await parent(a);
    const r = await a.signIn({ email: " ALEX@example.com", password: PW, keep: true, ip: "2.2.2.2", device: "Mac" });
    expect(r.ok).toBe(true);
  });

  it("gives the same answer for an unknown email and a wrong password", async () => {
    const a = make();
    await parent(a);
    const wrong = await a.signIn({ email: "alex@example.com", password: "nope nope nope", keep: true, ip: "2.2.2.2", device: "Mac" });
    const unknown = await a.signIn({ email: "who@example.com", password: PW, keep: true, ip: "2.2.2.2", device: "Mac" });
    expect(wrong).toEqual(unknown);
    expect(wrong).toMatchObject({ ok: false, status: 401 });
  });

  it("locks the account after 5 wrong tries, longer each time, at most 15 minutes", async () => {
    const a = make();
    await parent(a);
    const bad = (ip: string) => a.signIn({ email: "alex@example.com", password: "wrong wrong wrong", keep: true, ip, device: "Mac" });
    for (let i = 0; i < 5; i++) await bad(`9.9.9.${i}`);
    const locked = await a.signIn({ email: "alex@example.com", password: PW, keep: true, ip: "8.8.8.8", device: "Mac" });
    expect(locked).toMatchObject({ ok: false, status: 429, retryAfter: 60 });
    clock += MIN;
    await bad("9.9.9.9"); // 6th: 2 minutes
    expect(await bad("9.9.9.9")).toMatchObject({ status: 429, retryAfter: 120 });
    for (let i = 0; i < 6; i++) {
      clock += 15 * MIN;
      await bad("9.9.9.9");
    }
    const capped = await bad("9.9.9.9");
    expect(capped).toMatchObject({ status: 429 });
    expect((capped as { retryAfter: number }).retryAfter).toBeLessThanOrEqual(15 * 60);
    clock += 15 * MIN;
    expect((await a.signIn({ email: "alex@example.com", password: PW, keep: true, ip: "8.8.8.8", device: "Mac" })).ok).toBe(true);
  });

  it("counts parallel guesses too", async () => {
    const a = make();
    await parent(a);
    const tries = await Promise.all(
      Array.from({ length: 12 }, () => a.signIn({ email: "alex@example.com", password: "wrong wrong wrong", keep: true, ip: "5.5.5.5", device: "Mac" })),
    );
    expect(tries.filter((r) => !r.ok && r.status === 429).length).toBeGreaterThanOrEqual(7);
  });

  it("locks an address that tries many accounts", async () => {
    const a = make();
    for (let i = 0; i < 20; i++) await a.signIn({ email: `u${i}@x.co`, password: "wrong wrong", keep: true, ip: "4.4.4.4", device: "Mac" });
    expect(await a.signIn({ email: "new@x.co", password: "wrong wrong", keep: true, ip: "4.4.4.4", device: "Mac" })).toMatchObject({ status: 429 });
    expect(await a.signIn({ email: "new@x.co", password: "wrong wrong", keep: true, ip: "3.3.3.3", device: "Mac" })).toMatchObject({ status: 401 });
  });
});

describe("sessions", () => {
  it("without 'keep me signed in' ends after 12 idle hours; with it, slides on use", async () => {
    const a = make();
    await parent(a);
    const short = await a.signIn({ email: "alex@example.com", password: PW, keep: false, ip: "2.2.2.2", device: "Mac" });
    const kept = await a.signIn({ email: "alex@example.com", password: PW, keep: true, ip: "2.2.2.2", device: "iPad" });
    if (!short.ok || !kept.ok) throw new Error();
    clock += SESSION_TTL.short + 1;
    expect(a.session(short.token)).toBeNull();
    for (let i = 0; i < 5; i++) {
      clock += 30 * 24 * 60 * MIN;
      expect(a.session(kept.token)?.user.email).toBe("alex@example.com");
    }
  });

  it("signs out, and a parent can sign out anyone's device", async () => {
    const a = make();
    const p = await parent(a);
    const g = await join(a, p.user.id, "caregiver", "abuela@example.com");
    const gDevice = a.session(g.token)!.device.id;
    const pDevice = a.session(p.token)!.device.id;
    expect(a.endDevice(g.user.id, pDevice)).toMatchObject({ ok: false, status: 403 });
    expect(a.endDevice(p.user.id, gDevice)).toEqual({ ok: true });
    expect(a.session(g.token)).toBeNull();
    a.signOut(p.token);
    expect(a.session(p.token)).toBeNull();
    expect(a.session("not-a-token")).toBeNull();
  });
});

describe("family", () => {
  it("never leaves the family without a parent", async () => {
    const a = make();
    const p = await parent(a);
    expect(a.setRole(p.user.id, p.user.id, "caregiver")).toMatchObject({ ok: false, status: 409 });
    expect(a.removeUser(p.user.id, p.user.id)).toMatchObject({ ok: false, status: 409 });
    const j = await join(a, p.user.id, "parent", "sam@example.com", "Mom");
    expect(a.setRole(p.user.id, p.user.id, "caregiver")).toEqual({ ok: true });
    expect(a.setRole(j.user.id, j.user.id, "viewer")).toMatchObject({ ok: false, status: 409 });
  });

  it("only parents change roles; removing someone signs them out", async () => {
    const a = make();
    const p = await parent(a);
    const g = await join(a, p.user.id, "caregiver", "abuela@example.com");
    expect(a.setRole(g.user.id, g.user.id, "parent")).toMatchObject({ ok: false, status: 403 });
    expect(a.setRole(p.user.id, g.user.id, "viewer")).toEqual({ ok: true });
    expect(a.session(g.token)?.user.role).toBe("viewer");
    expect(a.removeUser(p.user.id, g.user.id)).toEqual({ ok: true });
    expect(a.session(g.token)).toBeNull();
    expect(a.listUsers().map((u) => u.email)).toEqual(["alex@example.com"]);
  });

  it("a reset link sets a new password and signs out every device", async () => {
    const a = make();
    const p = await parent(a);
    const g = await join(a, p.user.id, "caregiver", "abuela@example.com");
    const link = a.createResetLink(p.user.id, g.user.id);
    if (!link.ok) throw new Error();
    expect(a.peekInvite(link.token, ctx.ip)).toMatchObject({ state: "ok", kind: "reset", name: "Maria" });
    expect(a.listInvites()).toMatchObject([{ kind: "reset", forName: "Abuela", byName: "Alex" }]);
    const r = await a.acceptInvite(link.token, { password: "a brand new one" }, ctx);
    expect(r.ok).toBe(true);
    expect(a.session(g.token)).toBeNull();
    expect((await a.signIn({ email: "abuela@example.com", password: PW, keep: true, ip: "2.2.2.2", device: "x" })).ok).toBe(false);
    expect((await a.signIn({ email: "abuela@example.com", password: "a brand new one", keep: true, ip: "2.2.2.2", device: "x" })).ok).toBe(true);
  });

  it("changing your password keeps this device and signs out the others", async () => {
    const a = make();
    const p = await parent(a);
    const other = await a.signIn({ email: "alex@example.com", password: PW, keep: true, ip: "2.2.2.2", device: "iPad" });
    if (!other.ok) throw new Error();
    const here = a.session(p.token)!.device.id;
    expect(await a.changePassword(p.user.id, here, "wrong one!!", "another good one")).toMatchObject({ status: 400 });
    expect(await a.changePassword(p.user.id, here, PW, "another good one")).toEqual({ ok: true });
    expect(a.session(p.token)).not.toBeNull();
    expect(a.session(other.token)).toBeNull();
  });

  it("writes sign-ins, invites and role changes to the audit log", async () => {
    const a = make();
    const p = await parent(a);
    const g = await join(a, p.user.id, "caregiver", "abuela@example.com");
    a.setRole(p.user.id, g.user.id, "viewer");
    await a.signIn({ email: "alex@example.com", password: "nope nope nope", keep: true, ip: "2.2.2.2", device: "x" });
    const actions = a.recentAudit().map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["invite-created", "invite-accepted", "role-changed", "sign-in-failed"]));
  });
});

describe("photos", () => {
  const jpeg = (n = 64) => {
    const b = new Uint8Array(n);
    b.set([0xff, 0xd8, 0xff, 0xe0]);
    return b;
  };

  it("anyone sets their own picture; only a parent sets someone else's or the baby's", async () => {
    const a = make();
    const p = await parent(a);
    const g = await join(a, p.user.id, "caregiver", "abuela@example.com");
    const me = { kind: "user" as const, id: g.user.id };
    expect(a.setPhoto(g.user.id, me, jpeg())).toMatchObject({ ok: true });
    expect(a.setPhoto(g.user.id, { kind: "user", id: p.user.id }, jpeg())).toMatchObject({ status: 403 });
    expect(a.setPhoto(g.user.id, { kind: "baby" }, jpeg())).toMatchObject({ status: 403 });
    expect(a.removePhoto(g.user.id, { kind: "baby" })).toMatchObject({ status: 403 });
    expect(a.setPhoto(p.user.id, me, jpeg())).toMatchObject({ ok: true });
    expect(a.setPhoto(p.user.id, { kind: "baby" }, jpeg())).toMatchObject({ ok: true });
    expect(a.setPhoto(p.user.id, { kind: "user", id: "u_nobody" }, jpeg())).toMatchObject({ status: 404 });
  });

  it("keeps only small JPEGs", async () => {
    const a = make();
    const p = await parent(a);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
    expect(a.setPhoto(p.user.id, { kind: "baby" }, png)).toMatchObject({ status: 415 });
    expect(a.setPhoto(p.user.id, { kind: "baby" }, jpeg(PHOTO_MAX + 1))).toMatchObject({ status: 413 });
    expect(a.getPhoto({ kind: "baby" })).toBeNull();
  });

  it("gets a new version on every save, even in the same millisecond, and can be removed", async () => {
    const a = make();
    const p = await parent(a);
    const one = a.setPhoto(p.user.id, { kind: "baby" }, jpeg());
    const two = a.setPhoto(p.user.id, { kind: "baby" }, jpeg(80));
    if (!one.ok || !two.ok) throw new Error();
    expect(two.version).not.toBe(one.version);
    expect(a.photoVersions().baby).toBe(two.version);
    expect(a.getPhoto({ kind: "baby" })?.data.length).toBe(80);
    expect(a.removePhoto(p.user.id, { kind: "baby" })).toEqual({ ok: true });
    expect(a.photoVersions().baby).toBeNull();
    expect(a.recentAudit().map((e) => e.action)).toEqual(expect.arrayContaining(["photo-changed", "photo-removed"]));
  });

  it("removing a person removes their picture", async () => {
    const a = make();
    const p = await parent(a);
    const g = await join(a, p.user.id, "caregiver", "abuela@example.com");
    a.setPhoto(g.user.id, { kind: "user", id: g.user.id }, jpeg());
    expect(a.photoVersions().users[g.user.id]).toBeTruthy();
    a.removeUser(p.user.id, g.user.id);
    expect(a.photoVersions().users).toEqual({});
  });

  it("an existing database from before pictures, the shared log and passkeys keeps its people when it upgrades", () => {
    const dir = mkdtempSync(joinPath(tmpdir(), "ob-migrate-"));
    const path = joinPath(dir, "our-baby.db");
    try {
      // A database as the first version left it: the original tables and one parent.
      const first = createAuth({ path, cost: 1024 });
      first.db.exec("DROP TABLE passkeys; DROP TABLE photos; DROP TABLE log; DROP TABLE meta; PRAGMA user_version = 1;");
      first.db
        .prepare("INSERT INTO users (id, email, name, relation, role, pw_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run("u_old", "alex@example.com", "Alex", "Dad", "parent", "scrypt$x", 1);
      first.close();

      const raw = new DatabaseSync(path);
      expect((raw.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(1);
      raw.close();

      const again = createAuth({ path, cost: 1024 });
      expect((again.db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(4);
      expect(again.getUser("u_old")?.email).toBe("alex@example.com");
      expect(again.photoVersions()).toEqual({ baby: null, users: {} });
      expect(again.listPasskeys("u_old")).toEqual([]);
      again.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
