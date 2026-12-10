import "server-only";

// The only code that talks to Home Assistant. Runs on Our Baby's server; the
// browser only ever sees the normalised Owlet snapshot from /api/owlet/*.
//
// Safety rules (Home Assistant bans an IP after 5 failed logins):
// - A 401/403 stops every call. The stop is written to .ha-token-rejected.json
//   (git-ignored, shared with scripts/ha-check.mjs), so restarts and hot reloads
//   keep it. Calls resume only when the token in .env.local changes, or after the
//   user deletes that file (e.g. after lifting a ban on the server).
// - Never more than 2 requests at once, and every request re-checks the stop.
// - Only endpoints open to non-admin users (/api/states, /api/history/period).
// - No X-Forwarded-For or similar headers (HA answers those with 400).
// - Nothing runs on a timer: HA is asked only when a browser asks, and the live
//   answer is shared between tabs for 10 s (30 s after a failure).

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DemoKind } from "@/lib/owlet/demo";
import { demoStates, FIXTURE_KINDS, fixtureHistory, fixtureStates, type FixtureKind } from "@/lib/owlet/fixtures";
import { coveredUnion, detectSleep, downsample, parseHistory, summarize, type StatePoint } from "@/lib/owlet/history";
import { buildLive, discover, STATUS_DETAIL, statusOnly, type Discovery } from "@/lib/owlet/normalize";
import type { HaState, OwletLive, OwletSleep, OwletStatus, OwletVitals } from "@/lib/owlet/types";

const TIMEOUT_MS = 8_000;
const LIVE_CACHE_MS = 10_000;
const FAIL_CACHE_MS = 30_000;
const DISCOVERY_MS = 10 * 60_000;
const MAX_PARALLEL = 2;
const SERIES_STEPS = 96;

interface Config {
  base: string;
  token: string;
  /** Fingerprint of the token (never the token itself) for the rejected-token record. */
  hash: string;
}

interface RejectRecord {
  hash: string;
  status: number;
  at: string;
}

interface Memo {
  live?: { at: number; hash: string; value: OwletLive };
  inflight?: Promise<OwletLive>;
  discovery?: { at: number; hash: string; d: Discovery };
  /** Kept in memory only if the record file could not be written. */
  unsavedReject?: RejectRecord;
  active: number;
  queue: (() => void)[];
}

// One memo per server process, surviving dev hot reloads.
const g = globalThis as typeof globalThis & { __ourBabyHa?: Memo };
const memo: Memo = (g.__ourBabyHa ??= { active: 0, queue: [] });

export const fingerprint = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 16);

export function haConfig(): Config | null {
  const raw = process.env.HA_URL?.trim();
  const token = process.env.HA_TOKEN?.trim();
  if (!raw || !token) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  return { base: url.href.replace(/\/+$/, ""), token, hash: fingerprint(token) };
}

const rejectFile = () => join(process.env.OUR_BABY_STATE_DIR || process.cwd(), ".ha-token-rejected.json");

function rejectionFor(hash: string): RejectRecord | null {
  try {
    const r = JSON.parse(readFileSync(rejectFile(), "utf8")) as Partial<RejectRecord>;
    if (r && r.hash === hash && typeof r.status === "number") return r as RejectRecord;
  } catch {
    // no record (or unreadable): not rejected
  }
  return memo.unsavedReject?.hash === hash ? memo.unsavedReject : null;
}

function trip(hash: string, status: number) {
  const rec: RejectRecord = { hash, status, at: new Date().toISOString() };
  memo.live = undefined;
  memo.discovery = undefined;
  try {
    writeFileSync(rejectFile(), JSON.stringify(rec) + "\n");
    memo.unsavedReject = undefined;
  } catch {
    memo.unsavedReject = rec;
  }
}

const refusedStatus = (status: number): OwletStatus => (status === 403 ? "blocked" : "token-rejected");

async function slot<T>(fn: () => Promise<T>): Promise<T> {
  while (memo.active >= MAX_PARALLEL) await new Promise<void>((r) => memo.queue.push(r));
  memo.active++;
  try {
    return await fn();
  } finally {
    memo.active--;
    memo.queue.shift()?.();
  }
}

function describeError(e: unknown): string {
  const err = e as { name?: string; cause?: { code?: string } } | null;
  if (err?.name === "TimeoutError" || err?.name === "AbortError") return "Home Assistant didn't answer within 8 seconds.";
  const code = err?.cause?.code ?? "";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "The Home Assistant address couldn't be found (DNS).";
  if (code === "ECONNREFUSED") return "Home Assistant refused the connection.";
  if (code === "EHOSTUNREACH" || code === "ENETUNREACH" || code === "ETIMEDOUT" || code === "ECONNRESET")
    return "The home server isn't reachable from this computer.";
  if (/CERT|SSL|TLS|SELF_SIGNED|ALTNAME/i.test(code)) return "Home Assistant's certificate doesn't match the address.";
  return "Home Assistant couldn't be reached.";
}

type Got = { ok: true; data: unknown } | { ok: false; status: OwletStatus; detail: string };

async function haGet(cfg: Config, path: string): Promise<Got> {
  return slot(async () => {
    // Another request may have tripped the stop while this one waited.
    const rej = rejectionFor(cfg.hash);
    if (rej) return { ok: false, status: refusedStatus(rej.status), detail: STATUS_DETAIL[refusedStatus(rej.status)] };
    let res: Response;
    try {
      res = await fetch(cfg.base + path, {
        headers: { Authorization: `Bearer ${cfg.token}`, Accept: "application/json" },
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      return { ok: false, status: "unreachable", detail: describeError(e) };
    }
    if (res.status === 401 || res.status === 403) {
      trip(cfg.hash, res.status);
      await res.body?.cancel();
      return { ok: false, status: refusedStatus(res.status), detail: STATUS_DETAIL[refusedStatus(res.status)] };
    }
    if (!res.ok) {
      await res.body?.cancel();
      return { ok: false, status: "unreachable", detail: `Home Assistant answered HTTP ${res.status}.` };
    }
    try {
      return { ok: true, data: await res.json() };
    } catch {
      return { ok: false, status: "unreachable", detail: "Home Assistant sent an unreadable answer." };
    }
  });
}

/** Development-only test data, chosen on the command line (never in .env.local). */
function fixtureKind(): FixtureKind | null {
  if (process.env.NODE_ENV !== "development") return null;
  const k = process.env.OWLET_FIXTURE;
  return k && (FIXTURE_KINDS as readonly string[]).includes(k) ? (k as FixtureKind) : null;
}

const fixtureFailure = (k: FixtureKind): OwletStatus | null =>
  k === "unreachable" ? "unreachable" : k === "rejected" ? "token-rejected" : null;

const isState = (s: unknown): s is HaState =>
  !!s && typeof (s as HaState).entity_id === "string" && typeof (s as HaState).state === "string";

/** Current Owlet snapshot (shared between tabs for a few seconds). `demo`: the in-app demo instead. */
export async function getOwletLive(now = Date.now(), demo: DemoKind | null = null): Promise<OwletLive> {
  if (demo) return { ...buildLive(demoStates(demo, now), now), fixture: true, demo: true };
  const fx = fixtureKind();
  if (fx) {
    const fail = fixtureFailure(fx);
    return { ...(fail ? statusOnly(fail, now) : buildLive(fixtureStates(fx, now), now)), fixture: true };
  }
  const cfg = haConfig();
  if (!cfg) return statusOnly("not-configured", now);
  const rej = rejectionFor(cfg.hash);
  if (rej) return statusOnly(refusedStatus(rej.status), now);

  const c = memo.live;
  if (c && c.hash === cfg.hash && now - c.at < (c.value.status === "unreachable" ? FAIL_CACHE_MS : LIVE_CACHE_MS)) return c.value;
  if (memo.inflight) return memo.inflight;

  const p = (async () => {
    const r = await haGet(cfg, "/api/states");
    const t = Date.now();
    let value: OwletLive;
    if (!r.ok) value = statusOnly(r.status, t, r.detail);
    else if (!Array.isArray(r.data)) value = statusOnly("unreachable", t, "Home Assistant sent an unexpected answer.");
    else {
      // Everything except Owlet sock entities is dropped right here.
      const states = r.data.filter(isState);
      value = buildLive(states, t);
      memo.discovery = { at: t, hash: cfg.hash, d: discover(states) };
    }
    if (!rejectionFor(cfg.hash)) memo.live = { at: t, hash: cfg.hash, value };
    return value;
  })().finally(() => {
    memo.inflight = undefined;
  });
  memo.inflight = p;
  return p;
}

type Ready = { ok: true; cfg: Config; d: Discovery } | { ok: false; status: OwletStatus; detail: string | null };

/** Config + entity ids, refreshing the entity list through the live request if needed. */
async function ready(now: number): Promise<Ready> {
  const cfg = haConfig();
  if (!cfg) return { ok: false, status: "not-configured", detail: null };
  const rej = rejectionFor(cfg.hash);
  if (rej) return { ok: false, status: refusedStatus(rej.status), detail: null };
  const fresh = () => {
    const m = memo.discovery;
    return m && m.hash === cfg.hash && Date.now() - m.at < DISCOVERY_MS ? m.d : null;
  };
  const d = fresh();
  if (d) return { ok: true, cfg, d };
  const live = await getOwletLive(now);
  const d2 = fresh();
  return d2 ? { ok: true, cfg, d: d2 } : { ok: false, status: live.status, detail: live.detail };
}

const iso = (t: number) => new Date(t).toISOString();

function historyPath(ids: string[], from: number, to: number) {
  const q = new URLSearchParams({ filter_entity_id: ids.join(","), end_time: iso(to) });
  return `/api/history/period/${encodeURIComponent(iso(from))}?${q}&minimal_response&no_attributes&significant_changes_only=0`;
}

function vitalsFrom(hr: StatePoint[], o2: StatePoint[], from: number, to: number, now: number): OwletVitals {
  const end = Math.max(from, Math.min(to, now));
  const h = summarize(hr, from, end);
  const o = summarize(o2, from, end);
  return {
    status: "ok",
    detail: null,
    from: iso(from),
    to: iso(to),
    coverage: end > from ? coveredUnion([hr, o2], from, end) / (end - from) : 0,
    heartRate: h.stats,
    spo2: o.stats,
    heartRateUnit: "bpm",
    heartRateSeries: downsample(hr, from, end, SERIES_STEPS),
    spo2Series: downsample(o2, from, end, SERIES_STEPS),
  };
}

const emptyVitals = (status: OwletStatus, detail: string | null, from: number, to: number): OwletVitals => ({
  status,
  detail: detail ?? STATUS_DETAIL[status],
  from: iso(from),
  to: iso(to),
  coverage: 0,
  heartRate: null,
  spo2: null,
  heartRateUnit: "bpm",
  heartRateSeries: [],
  spo2Series: [],
});

/** Heart rate and SpO₂ during one range (e.g. a sleep session). */
export async function getOwletVitals(from: number, to: number, now = Date.now(), demo: DemoKind | null = null): Promise<OwletVitals> {
  const fx = demo ?? fixtureKind();
  if (fx) {
    const fail = fixtureFailure(fx);
    if (fail) return { ...emptyVitals(fail, null, from, to), fixture: true };
    const h = fixtureHistory(from, to);
    return { ...vitalsFrom(h.heartRate, h.spo2, from, to, now), fixture: true, ...(demo ? { demo: true } : {}) };
  }
  const r = await ready(now);
  if (!r.ok) return emptyVitals(r.status, r.detail, from, to);
  const { heartRateId, spo2Id } = r.d;
  if (!heartRateId) return emptyVitals("not-found", null, from, to);
  const got = await haGet(r.cfg, historyPath([heartRateId, spo2Id].filter((x): x is string => !!x), from, to));
  if (!got.ok) return emptyVitals(got.status, got.detail, from, to);
  const m = parseHistory(got.data);
  return vitalsFrom(m.get(heartRateId) ?? [], spo2Id ? (m.get(spo2Id) ?? []) : [], from, to, now);
}

const emptySleep = (status: OwletStatus, detail: string | null, from: number, to: number, available = false): OwletSleep => ({
  status,
  detail: detail ?? STATUS_DETAIL[status],
  from: iso(from),
  to: iso(to),
  periods: [],
  available,
});

/** Periods the sock reported as asleep in a range (suggestions only; never counted). */
export async function getOwletSleep(from: number, to: number, now = Date.now(), demo: DemoKind | null = null): Promise<OwletSleep> {
  const fx = demo ?? fixtureKind();
  if (fx) {
    const fail = fixtureFailure(fx);
    if (fail) return { ...emptySleep(fail, null, from, to), fixture: true };
    // Test periods only inside the last day, so older dates show the "nothing" state.
    const start = Math.max(from, now - 86_400_000);
    const h = start < to ? fixtureHistory(start, Math.min(to, now)).sleep : [];
    return {
      status: "ok",
      detail: null,
      from: iso(from),
      to: iso(to),
      periods: detectSleep(h, start, Math.min(to, now)),
      available: true,
      fixture: true,
      ...(demo ? { demo: true } : {}),
    };
  }
  const r = await ready(now);
  if (!r.ok) return emptySleep(r.status, r.detail, from, to);
  if (!r.d.sleepStateId)
    return { status: "ok", detail: "This sock has no sleep-state sensor in Home Assistant.", from: iso(from), to: iso(to), periods: [], available: false };
  const got = await haGet(r.cfg, historyPath([r.d.sleepStateId], from, to));
  if (!got.ok) return emptySleep(got.status, got.detail, from, to, true);
  const points = parseHistory(got.data).get(r.d.sleepStateId) ?? [];
  return {
    status: "ok",
    detail: null,
    from: iso(from),
    to: iso(to),
    periods: detectSleep(points, from, Math.min(to, now)),
    available: true,
  };
}

/** Tests only: forget cached answers between cases. */
export function resetHaMemoForTests() {
  memo.live = undefined;
  memo.inflight = undefined;
  memo.discovery = undefined;
  memo.unsavedReject = undefined;
  memo.active = 0;
  memo.queue = [];
}
