// The shared log: every family member's phone reads and writes the same entries,
// calendar plans and baby details here (the `log` table in the accounts database).
//
// How phones stay in step:
// - Every write takes the next `seq`. A phone asks for "everything after the seq I
//   have", plus the epoch, which changes only with a new database (then it reloads all).
// - A change says which version it was based on. If someone else changed the entry
//   since, it is refused as a conflict and the phone takes the server's copy.
// - Sending the same change twice (an answer lost on a bad connection) is harmless:
//   a change that is already stored answers "ok".
// - Only one sleep and one breastfeed can be running. A phone that starts a second one
//   gets the conflict and sees the one that is already running.
//
// Rules, checked here rather than in the screens:
// - Viewers change nothing. Caregivers log, edit and add calendar plans, but only a
//   parent deletes (or restores) someone else's entry. Only parents change the baby's
//   details or import a backup.
// - Who created an entry, and when, never changes after it is stored. A new entry is
//   always created by the person sending it (imports keep the names in the file).
//
// Demo mode, for before the baby is born: a parent fills the empty log with a sample
// baby and a week of entries that everyone in the family sees, labelled as a demo.
// "Start for real" (a parent, in Settings) empties the whole log for everyone and starts
// a new epoch, so every phone drops its copy, and changes still waiting on a phone from
// before are refused rather than landing in the real log. Accounts and pictures stay.

import type { DatabaseSync, StatementSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { checkBaby, checkEvent, checkItem, checkParent } from "../backup";
import { createDemoState, ALEX } from "../demo-data";
import type { Baby, BabyEvent, CalendarItem, Parent } from "../types";
import type { Role } from "./auth/core";

export interface Actor {
  id: string;
  role: Role;
}

/** Someone with an account, as the log names them on entries. */
export interface Member {
  id: string;
  displayName: string;
  role: Role;
}

export type Change =
  | { kind: "event"; data: unknown; base: number | null }
  | { kind: "item"; data: unknown; base: number | null }
  | { kind: "baby"; data: unknown };

type Stored = BabyEvent | CalendarItem | Baby;

export type ChangeResult =
  | { kind: Change["kind"]; id: string; status: "ok"; current: Stored }
  | { kind: Change["kind"]; id: string; status: "conflict" | "refused" | "invalid"; reason: string; current: Stored | null };

export interface Delta {
  epoch: string;
  seq: number;
  /** Everything, not just what changed (first load, a new database, or a phone ahead of the server). */
  full: boolean;
  /** Present when full or when it changed: null = not set up yet. */
  baby?: Baby | null;
  events: BabyEvent[];
  items: CalendarItem[];
  /** Everyone entries can name: accounts, then names from before accounts. */
  people: Parent[];
  /** The log is the sample (demo) one, until a parent starts for real. */
  demo: boolean;
}

export interface ImportInput {
  baby: Baby | null;
  parents: Parent[];
  events: BabyEvent[];
  items: CalendarItem[];
}

export type ImportResult = { ok: true; added: number; updated: number; skipped: number } | { ok: false; status: number; error: string };

export type DemoResult = { ok: true } | { ok: false; status: number; error: string };

/** What a phone hears about a change it made before the log was emptied ("Start for real"). */
export const RESET_REASON = "Our Baby was started fresh, so a change made on this phone before that wasn't saved.";

/** Biggest batch a phone sends at once (it sends the rest right after). */
export const CHANGES_MAX = 200;

type Row = { kind: string; id: string; data: string; version: number; created_by: string | null; seq: number };

const toneOf = (role: Role): Parent["tone"] => (role === "parent" ? "forest" : "walnut");
const running = (e: BabyEvent) => (e.type === "sleep" || e.type === "breastfeed") && e.endAt === null && e.deletedAt === null;
const KIND_WORD = { sleep: "sleep", breastfeed: "breastfeed" } as const;

export type Log = ReturnType<typeof createLog>;

export function createLog(db: DatabaseSync, opts: { members: () => Member[] }) {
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

  const epoch = () => (q("SELECT value FROM meta WHERE key = 'log_epoch'").get() as { value: string }).value;
  const isDemo = () => (q("SELECT value FROM meta WHERE key = 'log_mode'").get() as { value: string } | undefined)?.value === "demo";
  // The accounts database's audit log (lib/server/auth/core.ts): who started or ended the demo.
  const audit = (action: string, actor: string) => q("INSERT INTO audit (at, action, actor) VALUES (?, ?, ?)").run(Date.now(), action, actor);
  const maxSeq = () => (q("SELECT COALESCE(MAX(seq), 0) AS n FROM log").get() as { n: number }).n;
  const row = (kind: string, id: string) => q("SELECT * FROM log WHERE kind = ? AND id = ?").get(kind, id) as Row | undefined;

  function put(kind: string, id: string, data: object, version: number, createdBy: string | null) {
    q(
      `INSERT INTO log (kind, id, data, version, created_by, seq) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (kind, id) DO UPDATE SET data = excluded.data, version = excluded.version, seq = excluded.seq`,
    ).run(kind, id, JSON.stringify(data), version, createdBy, maxSeq() + 1);
  }

  function babyNow(): Baby | null {
    const r = q("SELECT data FROM log WHERE kind = 'baby' LIMIT 1").get() as { data: string } | undefined;
    return r ? (JSON.parse(r.data) as Baby) : null;
  }

  /** Another running sleep (or feed) than `id`, if there is one. */
  function otherRunning(type: "sleep" | "breastfeed", id: string): BabyEvent | null {
    const r = q(
      `SELECT data FROM log WHERE kind = 'event' AND id != ?
         AND json_extract(data, '$.type') = ? AND json_extract(data, '$.endAt') IS NULL AND json_extract(data, '$.deletedAt') IS NULL
       LIMIT 1`,
    ).get(id, type) as { data: string } | undefined;
    return r ? (JSON.parse(r.data) as BabyEvent) : null;
  }

  function people(): Parent[] {
    const members = opts.members();
    const known = new Set(members.map((m) => m.id));
    const legacy = (q("SELECT data FROM log WHERE kind = 'person'").all() as { data: string }[])
      .map((r) => JSON.parse(r.data) as Parent)
      .filter((p) => !known.has(p.id));
    return [...members.map((m) => ({ id: m.id, name: m.displayName, tone: toneOf(m.role) })), ...legacy];
  }

  // ---- reading ---------------------------------------------------------------------

  function pull(since: number, clientEpoch: string | null): Delta {
    const e = epoch();
    const top = maxSeq();
    const full = !(since > 0) || since > top || clientEpoch !== e;
    const rows = (full ? q("SELECT kind, data FROM log ORDER BY seq").all() : q("SELECT kind, data FROM log WHERE seq > ? ORDER BY seq").all(since)) as {
      kind: string;
      data: string;
    }[];
    const delta: Delta = { epoch: e, seq: top, full, events: [], items: [], people: people(), demo: isDemo() };
    if (full) delta.baby = null;
    for (const r of rows) {
      if (r.kind === "event") delta.events.push(JSON.parse(r.data));
      else if (r.kind === "item") delta.items.push(JSON.parse(r.data));
      else if (r.kind === "baby") delta.baby = JSON.parse(r.data);
    }
    return delta;
  }

  // ---- writing ---------------------------------------------------------------------

  function applyBaby(actor: Actor, data: unknown): ChangeResult {
    const current = babyNow();
    const fail = (status: "refused" | "invalid", reason: string): ChangeResult => ({ kind: "baby", id: current?.id ?? "baby", status, reason, current });
    if (actor.role !== "parent") return fail("refused", "Only a parent can change the baby's details.");
    const b = checkBaby(data);
    if (!b) return fail("invalid", "Those details don't look right.");
    // The server's own id: never the demo baby's, whatever the phone sent.
    const next: Baby = { ...b, id: current?.id ?? `baby-${randomBytes(6).toString("base64url")}` };
    if (current && JSON.stringify(current) === JSON.stringify(next)) return { kind: "baby", id: next.id, status: "ok", current };
    const r = row("baby", next.id);
    put("baby", next.id, next, (r?.version ?? 0) + 1, actor.id);
    return { kind: "baby", id: next.id, status: "ok", current: next };
  }

  function applyEntry(actor: Actor, kind: "event" | "item", data: unknown, base: number | null): ChangeResult {
    const rawId = data && typeof data === "object" && typeof (data as { id?: unknown }).id === "string" ? (data as { id: string }).id : "";
    const existingRow = rawId ? row(kind, rawId) : undefined;
    const existing = existingRow ? (JSON.parse(existingRow.data) as BabyEvent | CalendarItem) : null;
    const fail = (status: "conflict" | "refused" | "invalid", reason: string): ChangeResult => ({ kind, id: rawId, status, reason, current: existing });

    if (actor.role === "viewer") return fail("refused", "Viewers can see the log but not change it.");
    const checked = kind === "event" ? checkEvent(data) : checkItem(data);
    if (!checked) return fail("invalid", "That entry doesn't look right, so it wasn't saved.");
    const baby = babyNow();
    if (!baby) return fail("refused", "Add the baby's details first.");

    // Who made it and when stay as stored; a new entry is made by whoever sends it.
    // Someone else's name as the editor is replaced with the sender's.
    const createdBy = existingRow ? (existingRow.created_by ?? existing!.createdBy) : actor.id;
    const updatedBy = existing && checked.updatedBy === existing.updatedBy ? checked.updatedBy : actor.id;
    const next = {
      ...checked,
      babyId: baby.id,
      createdBy,
      createdAt: existing ? existing.createdAt : checked.createdAt,
      updatedBy,
    } as BabyEvent | CalendarItem;

    // Sent twice (the first answer got lost): already stored, nothing to do.
    if (existingRow && existingRow.data === JSON.stringify(next)) return { kind, id: next.id, status: "ok", current: existing! };

    if (existing) {
      // Based on an older copy than the one stored: someone changed it meanwhile.
      // (A phone that never heard back about its own new entry may send it again, edited.)
      const ownRetry = base === null && createdBy === actor.id;
      if (!ownRetry && base !== existingRow!.version) return fail("conflict", "Someone changed this entry on another phone. Their version was kept.");
      if (next.version <= existingRow!.version) return fail("invalid", "That change is older than the saved entry.");
      const deleting = (existing.deletedAt === null) !== (next.deletedAt === null);
      if (deleting && actor.role !== "parent" && createdBy !== actor.id) {
        return fail("refused", "Only a parent can delete or restore someone else's entry.");
      }
    } else if (base !== null) {
      return fail("conflict", "This entry isn't on the server any more.");
    }

    if (kind === "event" && running(next as BabyEvent)) {
      const type = (next as BabyEvent).type as "sleep" | "breastfeed";
      const other = otherRunning(type, next.id);
      if (other) {
        const who = people().find((p) => p.id === other.createdBy)?.name ?? "Someone";
        return fail("conflict", `${who} already has a ${KIND_WORD[type]} timer running.`);
      }
    }

    put(kind, next.id, next, next.version, createdBy);
    return { kind, id: next.id, status: "ok", current: next };
  }

  /**
   * A phone's changes, in order, in one transaction. `clientEpoch` is the log the phone
   * last heard from: changes made before the log was emptied are refused, every one.
   */
  function apply(actor: Actor, changes: Change[], clientEpoch: string | null = null): ChangeResult[] {
    return tx(() => {
      const list = changes.slice(0, CHANGES_MAX);
      if (clientEpoch !== null && clientEpoch !== epoch()) {
        return list.map((c): ChangeResult => {
          const id = (c.data as { id?: unknown } | null)?.id;
          return { kind: c.kind, id: typeof id === "string" ? id : c.kind, status: "refused", reason: RESET_REASON, current: null };
        });
      }
      return list.map((c) => (c.kind === "baby" ? applyBaby(actor, c.data) : applyEntry(actor, c.kind, c.data, c.base)));
    });
  }

  /**
   * Demo mode on: an empty log gets a sample baby (about 4½ months old) and a week of
   * entries, made relative to now, with nothing left running. The parent who starts it
   * stands in for the sample's "Alex"; the sample's other parent is kept as a name.
   */
  function startDemo(actor: Actor, nowMs: number): DemoResult {
    if (actor.role !== "parent") return { ok: false, status: 403, error: "Only a parent can start the demo." };
    return tx((): DemoResult => {
      if (babyNow()) return { ok: false, status: 409, error: "The baby's details are already set, so the demo can't start." };
      const sample = createDemoState(nowMs);
      const who = (id: string) => (id === ALEX ? actor.id : id);
      put("baby", sample.baby.id, sample.baby, 1, actor.id);
      for (const e of sample.events) {
        // The demo lasts weeks: a sample sleep still going would run (and block new ones) all that time.
        const endAt = e.endAt === null ? new Date(nowMs).toISOString() : e.endAt;
        const next = { ...e, endAt, createdBy: who(e.createdBy), updatedBy: who(e.updatedBy) };
        put("event", next.id, next, next.version, next.createdBy);
      }
      for (const p of sample.parents) if (p.id !== ALEX) put("person", p.id, p, 1, actor.id);
      q("INSERT INTO meta (key, value) VALUES ('log_mode', 'demo') ON CONFLICT (key) DO UPDATE SET value = excluded.value").run();
      audit("demo-started", actor.id);
      return { ok: true };
    });
  }

  /** "Start for real": the whole log goes (entries, calendar, the sample baby), for everyone. */
  function endDemo(actor: Actor): DemoResult {
    if (actor.role !== "parent") return { ok: false, status: 403, error: "Only a parent can start for real." };
    return tx((): DemoResult => {
      if (!isDemo()) return { ok: false, status: 409, error: "Our Baby isn't showing the demo." };
      q("DELETE FROM log").run();
      q("DELETE FROM meta WHERE key = 'log_mode'").run();
      q("UPDATE meta SET value = ? WHERE key = 'log_epoch'").run(randomBytes(8).toString("hex"));
      audit("demo-ended", actor.id);
      return { ok: true };
    });
  }

  /**
   * A backup (or this browser's entries from before sharing) added to the log: new
   * entries come in, ones on both sides keep the newer edit, demo entries stay out,
   * and the names of people from before accounts come along. Nothing is removed.
   */
  function importLog(actor: Actor, input: ImportInput): ImportResult {
    if (actor.role !== "parent") return { ok: false, status: 403, error: "Only a parent can import a backup." };
    return tx(() => {
      let added = 0;
      let updated = 0;
      let skipped = 0;
      let baby = babyNow();
      if (!baby && input.baby) {
        const r = applyBaby(actor, input.baby);
        if (r.status === "ok") baby = r.current as Baby;
      }
      if (!baby) return { ok: false as const, status: 409, error: "Add the baby's details first." };

      const named = new Set<string>();
      const take = (kind: "event" | "item", list: (BabyEvent | CalendarItem)[]) => {
        for (const raw of list) {
          const checked = kind === "event" ? checkEvent(raw) : checkItem(raw);
          if (!checked || (kind === "event" && (checked as BabyEvent).source === "demo")) {
            skipped++;
            continue;
          }
          const r = row(kind, checked.id);
          if (r && checked.version <= r.version) continue;
          const stored = r ? (JSON.parse(r.data) as BabyEvent | CalendarItem) : null;
          // Who made a stored entry, and when, stays as it is whatever the file says.
          const next = {
            ...checked,
            babyId: baby!.id,
            ...(stored ? { createdBy: stored.createdBy, createdAt: stored.createdAt } : {}),
          } as BabyEvent | CalendarItem;
          if (kind === "event" && running(next as BabyEvent) && otherRunning((next as BabyEvent).type as "sleep" | "breastfeed", next.id)) {
            skipped++;
            continue;
          }
          put(kind, next.id, next, next.version, r?.created_by ?? next.createdBy);
          named.add(next.createdBy).add(next.updatedBy);
          if (r) updated++;
          else added++;
        }
      };
      take("event", input.events);
      take("item", input.items);

      const members = new Set(opts.members().map((m) => m.id));
      for (const p of input.parents) {
        const person = checkParent(p);
        if (!person || members.has(person.id) || !named.has(person.id)) continue;
        const r = row("person", person.id);
        if (r && r.data === JSON.stringify(person)) continue;
        put("person", person.id, person, (r?.version ?? 0) + 1, actor.id);
      }
      return { ok: true as const, added, updated, skipped };
    });
  }

  return { epoch, pull, apply, importLog, startDemo, endDemo, isDemo, people, baby: babyNow };
}
