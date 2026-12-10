#!/usr/bin/env node
// Prints a one-time link to make a PARENT account on Our Baby, or a password reset link.
// There is no public sign-up: this is how the first account is made. Run it on the
// machine that runs Our Baby, from apps/web:
//
//   node scripts/invite-parent.mjs                         a link to join as a parent
//   node scripts/invite-parent.mjs --reset you@example.com  a new-password link for that account
//
// Open the link and fill in the form: you choose your own password there. This script
// never sees a password. The link works once and ends after 48 hours. Every link it makes
// is written to the audit log (as made by "setup").
//
// Reads only OUR_BABY_DATA_DIR and PUBLIC_ORIGIN, from the environment or apps/web/.env.local.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envFile = join(root, ".env.local");
const fromFile = existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
const setting = (key) => process.env[key] || fromFile[key] || "";

const dataDir = setting("OUR_BABY_DATA_DIR") || join(root, ".data");
const origin = (setting("PUBLIC_ORIGIN").split(",")[0] || "http://127.0.0.1:3000").trim().replace(/\/+$/, "");

// Node notes that core.ts is TypeScript loaded without a "type" field; that note is noise here.
process.removeAllListeners("warning");
const { createAuth } = await import("../src/lib/server/auth/core.ts");

const auth = createAuth({ path: join(dataDir, "our-baby.db") });
const [flag, email, ...rest] = process.argv.slice(2);
const hours = (ms) => Math.round((ms - Date.now()) / 3_600_000);

try {
  if (flag === "--reset" && email && rest.length === 0) {
    const user = auth.findUserByEmail(email);
    if (!user) {
      console.error(`No account uses ${email}. Nothing was made.`);
      process.exitCode = 1;
    } else {
      const r = auth.createResetLink(null, user.id);
      if (!r.ok) throw new Error(r.error);
      console.log(`Password reset link for ${user.name} (works once, for ${hours(r.expiresAt)} hours):\n\n  ${origin}/invite#${r.token}\n`);
      console.log("Opening it and saving a new password signs out all of their devices.");
    }
  } else if (flag === undefined) {
    const parents = auth.parentCount();
    const r = auth.createInvite(null, "parent");
    if (!r.ok) throw new Error(r.error);
    console.log(`Parent invite (works once, for ${hours(r.expiresAt)} hours):\n\n  ${origin}/invite#${r.token}\n`);
    console.log(
      parents === 0
        ? "Open it to make the first account. After that, invite everyone else from Settings → Family & sharing."
        : `There ${parents === 1 ? "is already 1 parent" : `are already ${parents} parents`}. This link makes one more. You can cancel it in Settings → Family & sharing.`,
    );
  } else {
    console.error("Usage:\n  node scripts/invite-parent.mjs\n  node scripts/invite-parent.mjs --reset you@example.com");
    process.exitCode = 1;
  }
} finally {
  auth.close();
}
