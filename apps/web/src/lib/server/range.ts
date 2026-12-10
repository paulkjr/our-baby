import "server-only";

export const NO_STORE = { "Cache-Control": "no-store" } as const;

/** ?from=ISO&to=ISO, from < to, at most maxSpanMs apart and not in the future. */
export function parseRange(url: string, maxSpanMs: number, now = Date.now()): { from: number; to: number } | null {
  const q = new URL(url).searchParams;
  const from = Date.parse(q.get("from") ?? "");
  const to = Date.parse(q.get("to") ?? "");
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > maxSpanMs || from > now) return null;
  return { from, to };
}

export const badRange = (what: string) =>
  Response.json({ error: `from and to must be ISO times, from before to and not in the future, at most ${what} apart.` }, { status: 400, headers: NO_STORE });
