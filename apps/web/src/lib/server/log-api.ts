import "server-only";

// The shared log over HTTP. Everyone signed in reads it; changes and imports are
// checked against the person's role in lib/server/log.ts.

import { BACKUP_MAX_BYTES, parseBackup } from "@/lib/backup";
import { displayName } from "./auth/core";
import { auth, json, readBytes, refuseCrossSite, requireUser } from "./auth";
import { CHANGES_MAX, createLog, type Change, type Log } from "./log";

const g = globalThis as typeof globalThis & { __ourBabyLog?: { log: Log; db: unknown } };

/** The log, in the accounts database. Made again if that database was (dev reloads). */
export function sharedLog(): Log {
  const a = auth();
  if (g.__ourBabyLog?.db !== a.db) {
    const log = createLog(a.db, {
      members: () => auth().listUsers().map((u) => ({ id: u.id, displayName: displayName(u), role: u.role })),
    });
    g.__ourBabyLog = { log, db: a.db };
  }
  return g.__ourBabyLog!.log;
}

/** A sync body: a few hundred changes is well under this. */
const SYNC_MAX_BYTES = 2 * 1024 * 1024;

const sinceOf = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : 0);
const epochOf = (v: unknown) => (typeof v === "string" && v.length <= 64 ? v : null);

/** GET ?since=<seq>&epoch=<id>: what changed after that seq (everything on a first visit). */
export async function getLog(req: Request) {
  const who = await requireUser();
  if (who instanceof Response) return who;
  const url = new URL(req.url);
  return json(sharedLog().pull(sinceOf(Number(url.searchParams.get("since"))), epochOf(url.searchParams.get("epoch"))));
}

async function bodyText(req: Request, max: number): Promise<string | Response> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return json({ error: "Send JSON." }, 415);
  const bytes = await readBytes(req, max);
  if (!bytes) return json({ error: "That's too much data at once." }, 413);
  return new TextDecoder().decode(bytes);
}

function changesOf(v: unknown): Change[] | null {
  if (!Array.isArray(v) || v.length > CHANGES_MAX) return null;
  const out: Change[] = [];
  for (const c of v) {
    if (!c || typeof c !== "object") return null;
    const { kind, data, base } = c as { kind?: unknown; data?: unknown; base?: unknown };
    if (kind === "baby") out.push({ kind, data });
    else if ((kind === "event" || kind === "item") && (base === null || (typeof base === "number" && Number.isInteger(base) && base > 0))) {
      out.push({ kind, data, base });
    } else return null;
  }
  return out;
}

/** POST { since, epoch, changes }: saves the phone's changes, then answers like GET. */
export async function syncLog(req: Request) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser();
  if (who instanceof Response) return who;
  const text = await bodyText(req, SYNC_MAX_BYTES);
  if (text instanceof Response) return text;
  let body: { since?: unknown; epoch?: unknown; changes?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: "That isn't JSON." }, 400);
  }
  const changes = changesOf(body?.changes ?? []);
  if (!changes) return json({ error: `Send at most ${CHANGES_MAX} changes, each an entry, a plan or the baby.` }, 400);
  const log = sharedLog();
  const results = changes.length ? log.apply({ id: who.user.id, role: who.user.role }, changes, epochOf(body.epoch)) : [];
  return json({ results, delta: log.pull(sinceOf(body.since), epochOf(body.epoch)) });
}

/** POST a backup file (or this browser's entries from before sharing): added to the log. Parents only. */
export async function importLog(req: Request) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser("parent");
  if (who instanceof Response) return who;
  const text = await bodyText(req, BACKUP_MAX_BYTES);
  if (text instanceof Response) return text;
  const parsed = parseBackup(text);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  const b = parsed.backup;
  const r = sharedLog().importLog({ id: who.user.id, role: who.user.role }, { baby: b.baby, parents: b.parents, events: b.events, items: b.items });
  return r.ok ? json(r) : json({ error: r.error }, r.status);
}

/** POST { action: "start" | "end" }: demo mode on (an empty log only) or "Start for real". Parents only. */
export async function demoLog(req: Request) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser("parent");
  if (who instanceof Response) return who;
  const text = await bodyText(req, 1024);
  if (text instanceof Response) return text;
  let action: unknown;
  try {
    action = (JSON.parse(text) as { action?: unknown } | null)?.action;
  } catch {
    return json({ error: "That isn't JSON." }, 400);
  }
  const actor = { id: who.user.id, role: who.user.role };
  const log = sharedLog();
  const r = action === "start" ? log.startDemo(actor, Date.now()) : action === "end" ? log.endDemo(actor) : null;
  if (!r) return json({ error: "Say start or end." }, 400);
  return r.ok ? json({ ok: true }) : json({ error: r.error }, r.status);
}
