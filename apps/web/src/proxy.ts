import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/shared";

// A quick first gate: without a session cookie, pages go to the sign-in page and
// the API answers 401. It only looks for the cookie. Every API route still checks
// the session itself (src/lib/server/auth), so a made-up cookie gets nothing.

/** Reachable while signed out. */
function isPublic(pathname: string) {
  return (
    pathname === "/login" ||
    pathname.startsWith("/login/") || // the dragon model and its picture
    pathname === "/invite" ||
    pathname === "/api/auth/sign-in" ||
    pathname === "/api/auth/passkey/sign-in" ||
    pathname === "/api/auth/sign-out" ||
    pathname.startsWith("/api/invites/")
  );
}

/** Where to go after signing in: a page of this app only. */
function nextOf(request: NextRequest) {
  const next = request.nextUrl.searchParams.get("next");
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : "/";
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Already signed in (a bookmark, a restored tab or a Home Screen icon on the sign-in page):
  // straight to the app. A cookie that no longer works is cleared there and comes back here.
  if (pathname === "/login" && request.cookies.has(SESSION_COOKIE)) return NextResponse.redirect(new URL(nextOf(request), request.url));
  if (isPublic(pathname) || request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const login = new URL("/login", request.url);
  if (pathname !== "/") login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything except Next's own files and files with an extension (icons, the dragon, the manifest).
  matcher: ["/((?!_next/static|_next/image|.*\\.[A-Za-z0-9]+$).*)"],
};
