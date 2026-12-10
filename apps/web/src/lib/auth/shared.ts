// Account words and shapes shared by the browser, the API routes and proxy.ts.
// No server code here: the browser bundle imports this file.

import type { Role } from "@/lib/server/auth/core";

export type { Role };

export const SESSION_COOKIE = "ob_session";
export const PASSWORD_MIN = 10;

export const ROLE_INFO: Record<Role, { label: string; blurb: string }> = {
  parent: { label: "Parent", blurb: "Everything, including settings and inviting people." },
  caregiver: { label: "Caregiver", blurb: "Logs and sees feeds, sleep, diapers and the calendar." },
  viewer: { label: "Viewer", blurb: "Sees everything, changes nothing." },
};

/** "Who are you to Mila?" Abuela comes first; everyone can also type their own words. */
const FAMILY = ["Abuela", "Abuelo", "Abuelito", "Tía", "Tío", "Uncle", "Aunt", "Cousin", "Nanny"];
export const RELATIONS: Record<Role, string[]> = { parent: ["Mom", "Dad"], caregiver: FAMILY, viewer: FAMILY };

/** The signed-in person, as /api/auth/me answers. */
export interface Me {
  id: string;
  email: string;
  name: string;
  relation: string;
  role: Role;
  /** Shown on their entries: the relation for family ("Abuela"), the name for parents. */
  displayName: string;
  deviceId: string;
  baby: string;
  /** Version of your picture, or null (then the initial shows). */
  photo: string | null;
  /** Version of the baby's picture, or null (then the dragon shows). */
  babyPhoto: string | null;
}

export interface FamilyDevice {
  id: string;
  device: string;
  keep: boolean;
  createdAt: number;
  lastSeenAt: number;
}

export interface FamilyMember {
  id: string;
  name: string;
  relation: string;
  role: Role;
  displayName: string;
  since: number;
  /** Parents see everyone's email; others only their own. */
  email?: string;
  /** Parents see everyone's devices; others only their own. */
  devices: FamilyDevice[];
  /** Version of their picture, or null. */
  photo: string | null;
}

export interface FamilyInvite {
  id: string;
  kind: "join" | "reset";
  role: Role | null;
  forName: string | null;
  byName: string | null;
  createdAt: number;
  expiresAt: number;
}

export interface FamilyView {
  me: string;
  deviceId: string;
  members: FamilyMember[];
  invites: FamilyInvite[];
}

export type InviteView =
  | { state: "ok"; kind: "join"; role: Role; invitedBy: string | null; expiresAt: number; baby: string; signedInAs: string | null }
  | { state: "ok"; kind: "reset"; name: string; expiresAt: number; baby: string; signedInAs: string | null }
  | { state: "unknown" | "used" | "expired" | "revoked" | "limited"; baby: string; signedInAs: string | null };

/** Only same-site paths are followed after signing in (never "//evil.example"). */
export function safeNext(v: string | null | undefined) {
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/";
}

/** Address of a picture; the version changes on every save, so the browser can keep it for good. */
export function photoUrl(target: { kind: "baby" } | { kind: "user"; id: string }, version: string) {
  const path = target.kind === "baby" ? "/api/photos/baby" : `/api/photos/user/${encodeURIComponent(target.id)}`;
  return `${path}?v=${encodeURIComponent(version)}`;
}
