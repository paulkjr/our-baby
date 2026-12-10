import { connection } from "next/server";
import { deletePhoto, getPhoto, putPhoto } from "@/lib/server/auth/photos";

const BABY = { kind: "baby" } as const;

/** The baby's picture (everyone signed in sees it; parents change it). */
export async function GET(req: Request) {
  await connection();
  return getPhoto(req, BABY);
}

export async function PUT(req: Request) {
  return putPhoto(req, BABY);
}

export async function DELETE(req: Request) {
  return deletePhoto(req, BABY);
}
