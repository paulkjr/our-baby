// Browser side of accounts: calls to Our Baby's own API, and the way back to sign-in.

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

const OFFLINE = "Can't reach Our Baby right now. Check the connection and try again.";

/** Sends the browser to the sign-in page, coming back to this page afterwards. */
export function toLogin() {
  if (typeof window === "undefined" || window.location.pathname === "/login") return;
  const here = window.location.pathname + window.location.search;
  window.location.replace(here === "/" ? "/login" : `/login?next=${encodeURIComponent(here)}`);
}

/** JSON call to Our Baby's API. A 401 (signed out, removed, or the session ended) goes to sign-in. */
export async function api<T>(path: string, init: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {}): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? "GET",
      cache: "no-store",
      headers: init.body === undefined ? undefined : { "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    return { ok: false, status: 0, error: OFFLINE };
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (res.status === 401 && !path.startsWith("/api/invites/")) toLogin();
  if (!res.ok) return { ok: false, status: res.status, error: data?.error ?? `Our Baby's server answered HTTP ${res.status}.` };
  return { ok: true, data: data as T };
}

export async function signOut() {
  await api("/api/auth/sign-out", { method: "POST" });
  window.location.replace("/login");
}

/** Sends a picture (a JPEG the app made) to a /api/photos address. */
export async function putPhoto(path: string, jpeg: Blob): Promise<ApiResult<{ version: string }>> {
  let res: Response;
  try {
    res = await fetch(path, { method: "PUT", cache: "no-store", headers: { "content-type": "image/jpeg" }, body: jpeg });
  } catch {
    return { ok: false, status: 0, error: OFFLINE };
  }
  const data = (await res.json().catch(() => null)) as { version?: string; error?: string } | null;
  if (res.status === 401) toLogin();
  if (!res.ok || !data?.version) return { ok: false, status: res.status, error: data?.error ?? `Our Baby's server answered HTTP ${res.status}.` };
  return { ok: true, data: { version: data.version } };
}
