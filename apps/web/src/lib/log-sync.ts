// Pure parts of keeping a phone in step with the shared log (the store does the
// saving and the network). The phone keeps the server's copy, plus its own changes
// that haven't been confirmed yet ("pending"); screens see the two laid together.

import type { Baby, BabyEvent, CalendarItem, Parent } from "./types";

export type Pending =
  | { kind: "event"; id: string; data: BabyEvent; base: number | null }
  | { kind: "item"; id: string; data: CalendarItem; base: number | null }
  | { kind: "baby"; id: "baby"; data: Baby };

export type Stored = BabyEvent | CalendarItem | Baby;

/** One answer per sent change (see lib/server/log.ts). */
export type Result =
  | { kind: Pending["kind"]; id: string; status: "ok"; current: Stored }
  | { kind: Pending["kind"]; id: string; status: "conflict" | "refused" | "invalid"; reason: string; current: Stored | null };

export interface Delta {
  epoch: string;
  seq: number;
  full: boolean;
  baby?: Baby | null;
  events: BabyEvent[];
  items: CalendarItem[];
  people: Parent[];
  /** The sample (demo) log, until a parent starts for real. */
  demo?: boolean;
}

/** The server's copy as this phone last heard it. */
export interface ServerCopy {
  /** Whose copy (a different person signing in on this phone starts fresh). */
  user: string;
  epoch: string | null;
  seq: number;
  /** false until the first answer: then "no baby" means "not set up yet", not "not loaded". */
  loaded: boolean;
  baby: Baby | null;
  people: Parent[];
  events: BabyEvent[];
  items: CalendarItem[];
  /** The log is the sample (demo) one. */
  demo?: boolean;
}

export const emptyCopy = (user: string): ServerCopy => ({ user, epoch: null, seq: 0, loaded: false, baby: null, people: [], events: [], items: [] });

export const keyOf = (p: Pick<Pending, "kind" | "id">) => `${p.kind}:${p.id}`;

function lay<T extends { id: string }>(list: T[], pending: Map<string, Pending>, kind: "event" | "item"): T[] {
  let changed = false;
  const seen = new Set<string>();
  const out = list.map((x) => {
    const p = pending.get(`${kind}:${x.id}`);
    seen.add(x.id);
    if (!p) return x;
    changed = true;
    return p.data as unknown as T;
  });
  for (const p of pending.values()) {
    if (p.kind === kind && !seen.has(p.id)) {
      out.push(p.data as unknown as T);
      changed = true;
    }
  }
  return changed ? out : list;
}

/** What the screens show: the server's copy with this phone's unconfirmed changes on top. */
export function overlay(server: ServerCopy, pending: Map<string, Pending>) {
  const baby = pending.get("baby:baby");
  return {
    baby: baby ? (baby.data as Baby) : server.baby,
    events: lay(server.events, pending, "event"),
    items: lay(server.items, pending, "item"),
  };
}

type View = ReturnType<typeof overlay>;

/**
 * Queues what a local change touched (compared by reference). An entry keeps the
 * server version it was first edited from, so the server can tell if someone else
 * changed it meanwhile.
 */
export function queue(pending: Map<string, Pending>, server: ServerCopy, before: View, after: View): Map<string, Pending> {
  const next = new Map(pending);
  const serverVersion = (kind: "event" | "item", id: string) =>
    (kind === "event" ? server.events : server.items).find((x) => x.id === id)?.version ?? null;
  const diff = <T extends BabyEvent | CalendarItem>(kind: "event" | "item", a: T[], b: T[]) => {
    if (a === b) return;
    const old = new Map(a.map((x) => [x.id, x]));
    for (const x of b) {
      if (old.get(x.id) === x) continue;
      const had = next.get(`${kind}:${x.id}`);
      const base = had && had.kind === kind ? had.base : serverVersion(kind, x.id);
      next.set(`${kind}:${x.id}`, { kind, id: x.id, data: x, base } as Pending);
    }
  };
  diff("event", before.events, after.events);
  diff("item", before.items, after.items);
  if (after.baby && after.baby !== before.baby) next.set("baby:baby", { kind: "baby", id: "baby", data: after.baby });
  return next;
}

function upsert<T extends { id: string }>(list: T[], x: T): T[] {
  const i = list.findIndex((y) => y.id === x.id);
  if (i < 0) return [...list, x];
  const out = list.slice();
  out[i] = x;
  return out;
}

function upsertMany<T extends { id: string }>(list: T[], xs: T[]): T[] {
  if (!xs.length) return list;
  const at = new Map(list.map((x, i) => [x.id, i]));
  const out = list.slice();
  for (const x of xs) {
    const i = at.get(x.id);
    if (i === undefined) {
      at.set(x.id, out.length);
      out.push(x);
    } else out[i] = x;
  }
  return out;
}

/** The server's answer laid onto its copy: everything (full) or what changed. */
export function applyDelta(server: ServerCopy, d: Delta): ServerCopy {
  if (d.full) {
    return { ...server, epoch: d.epoch, seq: d.seq, loaded: true, baby: d.baby ?? null, people: d.people, events: d.events, items: d.items, demo: d.demo === true };
  }
  return {
    ...server,
    epoch: d.epoch,
    seq: d.seq,
    loaded: true,
    baby: d.baby === undefined ? server.baby : d.baby,
    people: d.people,
    demo: d.demo === true,
    events: upsertMany(server.events, d.events),
    items: upsertMany(server.items, d.items),
  };
}

/**
 * A sync answer: the results for what was sent, then what changed on the server.
 * A sent change that is still the latest local one leaves "pending"; one edited again
 * while on its way stays, now based on the server's new version. A refused or
 * conflicting change gives way to the server's copy. Returns messages for the person.
 */
export function applyAnswer(
  server: ServerCopy,
  pending: Map<string, Pending>,
  sent: Pending[],
  results: Result[],
  delta: Delta,
): { server: ServerCopy; pending: Map<string, Pending>; notices: string[] } {
  let s = server;
  const p = new Map(pending);
  const notices: string[] = [];
  results.forEach((r, i) => {
    const mine = sent[i];
    if (!mine) return;
    const key = keyOf(mine);
    if (r.kind === "baby") {
      if (r.current) s = { ...s, baby: r.current as Baby };
    } else if (r.current) {
      s = r.kind === "event" ? { ...s, events: upsert(s.events, r.current as BabyEvent) } : { ...s, items: upsert(s.items, r.current as CalendarItem) };
    } else if (r.status !== "ok") {
      // A new entry the server didn't take: it goes away here too.
      s = r.kind === "event" ? { ...s, events: s.events.filter((e) => e.id !== r.id) } : { ...s, items: s.items.filter((x) => x.id !== r.id) };
    }
    const now = p.get(key);
    if (r.status === "ok") {
      if (now === mine) p.delete(key);
      else if (now && now.kind !== "baby" && r.current && "version" in r.current) p.set(key, { ...now, base: r.current.version } as Pending);
    } else {
      p.delete(key);
      notices.push(r.reason);
    }
  });
  // The same message once (several changes refused for one reason, like a fresh start).
  return { server: applyDelta(s, delta), pending: p, notices: [...new Set(notices)] };
}
