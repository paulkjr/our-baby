#!/usr/bin/env node
// One-off, READ-ONLY check of what Home Assistant exposes for the Owlet sock.
// Run once from apps/web:   node scripts/ha-check.mjs
//
// Reads HA_URL and HA_TOKEN from apps/web/.env.local (git-ignored). The token is
// never printed. Only GETs and read-only websocket queries are sent; no service is
// called and nothing on the server changes. It prints (and saves to
// docs/owlet/ha-check-result.json) only Owlet entities, never other house data.
//
// Safety: Home Assistant bans an IP after 5 failed logins (ip_ban_enabled). This
// script makes ONE authenticated attempt and stops at the first 401/403. It shares
// the app's rejected-token record (apps/web/.ha-token-rejected.json): a token that
// was rejected once is never sent again, by this script or by the app, until the
// token in .env.local changes. Only endpoints open to non-admin users are used
// (a 401 from an admin-only endpoint would also count as a failed login). It sends
// no X-Forwarded-For header (HA answers those with 400).

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const envFile = join(here, "..", ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const base = (process.env.HA_URL ?? "").replace(/\/+$/, "");
const token = process.env.HA_TOKEN ?? "";
if (!base || !token) {
  console.error("Missing HA_URL or HA_TOKEN in apps/web/.env.local. Nothing was sent.");
  process.exit(1);
}

// Same record and token fingerprint as src/lib/server/ha.ts.
const rejectFile = join(here, "..", ".ha-token-rejected.json");
const hash = createHash("sha256").update(token).digest("hex").slice(0, 16);
if (existsSync(rejectFile)) {
  let rec = null;
  try {
    rec = JSON.parse(readFileSync(rejectFile, "utf8"));
  } catch {
    // unreadable record: treat as absent
  }
  if (rec && rec.hash === hash) {
    console.error(`This token was already refused by Home Assistant (HTTP ${rec.status} at ${rec.at}). Nothing was sent.`);
    console.error("Create a new token and put it in .env.local. If the Mac was banned, remove the ban on the server first.");
    process.exit(2);
  }
}

const OWLET = /owlet/i;
const DAY = 86_400_000;
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
const out = { checkedAt: new Date().toISOString(), host: new URL(base).host };

async function get(path) {
  const res = await fetch(base + path, { headers, signal: AbortSignal.timeout(15_000) });
  if (res.status === 401 || res.status === 403) {
    writeFileSync(rejectFile, JSON.stringify({ hash, status: res.status, at: new Date().toISOString() }) + "\n");
    console.error(`Token rejected (${res.status}). Stopping now: HA bans an IP after 5 failed logins.`);
    console.error("Create a new token, update .env.local, and only then run this again.");
    process.exit(2);
  }
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}`);
  return res.json();
}

/** Minimal HA websocket client: auth, then sequential commands. */
function ws() {
  const url = base.replace(/^http/, "ws") + "/api/websocket";
  const sock = new WebSocket(url);
  let id = 0;
  const waiting = new Map();
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("websocket timeout")), 15_000);
    sock.addEventListener("message", (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === "auth_required") sock.send(JSON.stringify({ type: "auth", access_token: token }));
      else if (m.type === "auth_ok") {
        clearTimeout(t);
        resolve();
      } else if (m.type === "auth_invalid") {
        clearTimeout(t);
        reject(new Error("websocket auth rejected (stopping)"));
      } else if (m.type === "result" && waiting.has(m.id)) {
        const { ok, fail } = waiting.get(m.id);
        waiting.delete(m.id);
        if (m.success) ok(m.result);
        else fail(new Error(m.error?.message ?? "command failed"));
      }
    });
    sock.addEventListener("error", () => reject(new Error("websocket error")));
  });
  return {
    ready,
    send(msg) {
      const n = ++id;
      return new Promise((ok, fail) => {
        waiting.set(n, { ok, fail });
        sock.send(JSON.stringify({ id: n, ...msg }));
        setTimeout(() => waiting.has(n) && (waiting.delete(n), fail(new Error(`${msg.type} timeout`))), 30_000);
      });
    },
    close: () => sock.close(),
  };
}

try {
  // 1. API reachable and token accepted (one attempt).
  out.api = (await get("/api/")).message;

  // 2. Owlet entities only.
  const states = await get("/api/states");
  out.entities = states
    .filter((s) => OWLET.test(s.entity_id))
    .map((s) => ({
      entity_id: s.entity_id,
      state: s.state,
      unit: s.attributes.unit_of_measurement ?? null,
      device_class: s.attributes.device_class ?? null,
      state_class: s.attributes.state_class ?? null,
      options: s.attributes.options ?? null,
      name: s.attributes.friendly_name ?? null,
      last_changed: s.last_changed,
      last_updated: s.last_updated,
    }))
    .sort((a, b) => a.entity_id.localeCompare(b.entity_id));
  out.owletEntityCount = out.entities.length;

  // 3. Version, time zone, statistics and how far back the recorder goes (websocket,
  //    read-only; a refused websocket command is an error message, not a failed login).
  const c = ws();
  await c.ready;
  try {
    const cfg = await c.send({ type: "get_config" });
    out.ha = { version: cfg.version, time_zone: cfg.time_zone, unit_system: cfg.unit_system };
  } catch (e) {
    out.ha = `not available: ${e.message}`;
  }
  try {
    const ids = await c.send({ type: "recorder/list_statistic_ids", statistic_type: "mean" });
    out.statistics = ids.filter((s) => OWLET.test(s.statistic_id)).map((s) => s.statistic_id);
  } catch (e) {
    out.statistics = `not available: ${e.message}`;
  }
  const sensorIds = out.entities.filter((e) => e.entity_id.startsWith("sensor.")).map((e) => e.entity_id);
  if (sensorIds.length) {
    try {
      const hist = await c.send({
        type: "history/history_during_period",
        start_time: new Date(Date.now() - 60 * DAY).toISOString(),
        entity_ids: sensorIds,
        minimal_response: true,
        no_attributes: true,
      });
      out.history = Object.fromEntries(
        Object.entries(hist).map(([id, rows]) => {
          const times = rows.map((r) => (r.lu ?? r.lc) * 1000).filter(Number.isFinite);
          const values = [...new Set(rows.map((r) => r.s))];
          return [
            id,
            {
              rows: rows.length,
              earliest: times.length ? new Date(Math.min(...times)).toISOString() : null,
              distinctValues: values.length <= 12 ? values : `${values.length} distinct`,
            },
          ];
        }),
      );
    } catch (e) {
      out.history = `not available: ${e.message}`;
    }
  }
  c.close();
} catch (e) {
  out.error = e.message;
  console.error(`Stopped: ${e.message}`);
}

const dest = join(here, "..", "..", "..", "docs", "owlet", "ha-check-result.json");
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
console.log(`\nSaved to ${dest}`);
