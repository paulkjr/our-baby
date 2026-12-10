// Our Baby's nightly database copy. Runs next to the app on the server (same image,
// its own small container), so a problem here never touches the app.
//
// Every night at 03:30 (server time) it writes /data/backups/our-baby-YYYY-MM-DD.db with
// SQLite's VACUUM INTO: one consistent file, made while the app keeps running. The newest
// 30 are kept. It also makes today's copy at start if there isn't one yet.

import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const dir = process.env.OUR_BABY_DATA_DIR || "/data";
const source = join(dir, "our-baby.db");
const out = join(dir, "backups");
const keep = Math.max(1, Number(process.env.OUR_BABY_BACKUPS_KEEP) || 30);
const AT_HOUR = 3;
const AT_MINUTE = 30;
const NAME = /^our-baby-\d{4}-\d{2}-\d{2}\.db$/;

const pad = (n) => String(n).padStart(2, "0");
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fileFor = (d) => join(out, `our-baby-${dayOf(d)}.db`);

function backup() {
  if (!existsSync(source)) {
    console.log("backup: no database yet, nothing to copy");
    return;
  }
  mkdirSync(out, { recursive: true });
  const file = fileFor(new Date());
  const tmp = `${file}.tmp`;
  rmSync(tmp, { force: true });
  const db = new DatabaseSync(source);
  try {
    db.exec("PRAGMA busy_timeout = 15000");
    db.exec(`VACUUM INTO '${tmp.replaceAll("'", "''")}'`);
  } finally {
    db.close();
  }
  renameSync(tmp, file);
  const all = readdirSync(out).filter((f) => NAME.test(f)).sort();
  for (const old of all.slice(0, Math.max(0, all.length - keep))) rmSync(join(out, old));
  console.log(`backup: saved ${file} (keeping the newest ${keep})`);
}

function safely() {
  try {
    backup();
  } catch (e) {
    console.error("backup failed, trying again next night:", e instanceof Error ? e.message : e);
  }
}

function msUntilNext() {
  const now = new Date();
  const next = new Date(now);
  next.setHours(AT_HOUR, AT_MINUTE, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

function schedule() {
  setTimeout(() => {
    safely();
    schedule();
  }, msUntilNext());
}

if (!existsSync(fileFor(new Date()))) safely();
schedule();
console.log(`backup: next copy at ${pad(AT_HOUR)}:${pad(AT_MINUTE)}`);
