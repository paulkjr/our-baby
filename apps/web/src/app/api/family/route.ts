import { connection } from "next/server";
import type { FamilyView } from "@/lib/auth/shared";
import { displayName } from "@/lib/server/auth/core";
import { auth, json, requireUser } from "@/lib/server/auth";

/** The family list. Parents also get emails, everyone's devices and the open invites. */
export async function GET() {
  await connection();
  const who = await requireUser();
  if (who instanceof Response) return who;
  const a = auth();
  const parent = who.user.role === "parent";
  const devices = a.listDevices(parent ? undefined : who.user.id);
  const photos = a.photoVersions().users;
  const view: FamilyView = {
    me: who.user.id,
    deviceId: who.device.id,
    members: a.listUsers().map((u) => ({
      id: u.id,
      name: u.name,
      relation: u.relation,
      role: u.role,
      displayName: displayName(u),
      since: u.createdAt,
      ...(parent || u.id === who.user.id ? { email: u.email } : {}),
      devices: devices
        .filter((d) => d.userId === u.id)
        .map((d) => ({ id: d.id, device: d.device, keep: d.keep, createdAt: d.createdAt, lastSeenAt: d.lastSeenAt })),
      photo: photos[u.id] ?? null,
    })),
    invites: parent
      ? a.listInvites().map((i) => ({
          id: i.id,
          kind: i.kind,
          role: i.role,
          forName: i.forName,
          byName: i.byName,
          createdAt: i.createdAt,
          expiresAt: i.expiresAt,
        }))
      : [],
  };
  return json(view);
}
