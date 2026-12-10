import "server-only";

// Profile pictures over HTTP: the baby's and each person's. The app crops and
// re-encodes every picture to a 512 px JPEG in the browser before sending it,
// so the server only ever keeps small JPEGs without the phone's location data.

import { NO_STORE } from "@/lib/server/range";
import { PHOTO_MAX, type PhotoTarget } from "./core";
import { auth, clientIp, failure, json, readBytes, refuseCrossSite, requireUser } from "./index";

/** The picture, cached for good when asked for by its current version (the URL changes on every save). */
export async function getPhoto(req: Request, target: PhotoTarget) {
  const who = await requireUser();
  if (who instanceof Response) return who;
  const photo = auth().getPhoto(target);
  if (!photo) return json({ error: "No picture yet." }, 404);
  const current = new URL(req.url).searchParams.get("v") === photo.version;
  return new Response(new Uint8Array(photo.data), {
    headers: {
      ...(current ? { "Cache-Control": "private, max-age=31536000, immutable" } : NO_STORE),
      "Content-Type": "image/jpeg",
      "Content-Length": String(photo.data.length),
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** Saves a new picture. Yours: anyone. Someone else's or the baby's: a parent. */
export async function putPhoto(req: Request, target: PhotoTarget) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser();
  if (who instanceof Response) return who;
  if ((req.headers.get("content-type") ?? "").toLowerCase() !== "image/jpeg") return json({ error: "Send a JPEG." }, 415);
  const bytes = await readBytes(req, PHOTO_MAX);
  if (!bytes) return json({ error: "That picture is too big." }, 413);
  const r = auth().setPhoto(who.user.id, target, bytes, clientIp(req));
  return r.ok ? json({ version: r.version }) : failure(r);
}

/** Removes a picture; the app goes back to the initial (or the dragon, for the baby). */
export async function deletePhoto(req: Request, target: PhotoTarget) {
  const refused = refuseCrossSite(req);
  if (refused) return refused;
  const who = await requireUser();
  if (who instanceof Response) return who;
  const r = auth().removePhoto(who.user.id, target, clientIp(req));
  return r.ok ? json({ ok: true }) : failure(r);
}
