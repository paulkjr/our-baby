import { connection } from "next/server";
import { deletePhoto, getPhoto, putPhoto } from "@/lib/server/auth/photos";

type Ctx = { params: Promise<{ id: string }> };

/** A person's picture (everyone signed in sees it; you change yours, a parent anyone's). */
export async function GET(req: Request, { params }: Ctx) {
  await connection();
  return getPhoto(req, { kind: "user", id: (await params).id });
}

export async function PUT(req: Request, { params }: Ctx) {
  return putPhoto(req, { kind: "user", id: (await params).id });
}

export async function DELETE(req: Request, { params }: Ctx) {
  return deletePhoto(req, { kind: "user", id: (await params).id });
}
