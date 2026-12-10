"use client";

import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type SyntheticEvent } from "react";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { askPhone, bio, canPasskey, cancelled, forgetOnPhone, type Bio, type SignInOptions } from "@/lib/auth/passkey";
import { safeNext } from "@/lib/auth/shared";
import { BioGlyph } from "./BioGlyph";
import { AuthFrame, card as cardClass, caretLook, field, shake } from "./AuthFrame";
import type { DinoMood } from "./DinoMascot";

/**
 * Asks the phone's password manager to keep this sign-in (Chrome on Android shows "Save
 * password?" for this). Safari has no such call: it offers to save on its own when the
 * form is sent. Either way the password goes only to the phone's own password manager.
 */
function offerToSave(email: string, password: string) {
  const PC = (window as unknown as { PasswordCredential?: new (init: { id: string; password: string; name?: string }) => Credential })
    .PasswordCredential;
  if (!PC || !navigator.credentials?.store) return;
  navigator.credentials.store(new PC({ id: email, password, name: email })).catch(() => {});
}

const OFFLINE = "Can't reach Our Baby right now. Check the connection and try again.";
/**
 * Sign-in options are fetched ahead, because an iPhone wants Face ID to start right from the tap
 * (a network wait in between can lose it). They're renewed after 3 minutes; the server keeps a
 * challenge for 5, so older than 4½ the button waits for new ones.
 */
const OPTIONS_RENEW = 3 * 60_000;
const OPTIONS_USABLE = 4.5 * 60_000;

async function passkeyOptions(): Promise<SignInOptions | null> {
  try {
    const res = await fetch("/api/auth/passkey/sign-in", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    if (!res.ok) return null;
    return ((await res.json()) as { options: SignInOptions }).options;
  } catch {
    return null;
  }
}

export function LoginScreen() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const dino = useRef<HTMLDivElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [keep, setKeep] = useState(true);
  const [focus, setFocus] = useState<"email" | "password" | null>(null);
  const [look, setLook] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState(0);
  const [hint, setHint] = useState(false);
  /** Face ID / fingerprint, once we know this browser has it. */
  const [pk, setPk] = useState<Bio | null>(null);
  const [pkHint, setPkHint] = useState(false);
  const pkOptions = useRef<{ options: SignInOptions; at: number } | null>(null);
  /** The button works only with options in hand. */
  const [pkReady, setPkReady] = useState(false);
  const loadOptions = useCallback(async () => {
    const options = await passkeyOptions();
    if (options) pkOptions.current = { options, at: Date.now() };
    setPkReady(!!pkOptions.current);
  }, []);

  useEffect(() => {
    if (!canPasskey()) return;
    // Known only in the browser, so it's set after the first paint (no server/browser mismatch).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPk(bio());
    void loadOptions();
    const renew = () => {
      if (document.visibilityState !== "visible") return;
      const age = pkOptions.current ? Date.now() - pkOptions.current.at : Infinity;
      if (age > OPTIONS_USABLE) {
        pkOptions.current = null;
        setPkReady(false);
      }
      if (age > OPTIONS_RENEW) void loadOptions();
    };
    const timer = window.setInterval(renew, 30_000);
    document.addEventListener("visibilitychange", renew);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", renew);
    };
  }, [loadOptions]);

  const follow = (e: SyntheticEvent<HTMLInputElement>) => setLook(caretLook(e.currentTarget, dino.current));

  // While the password is hidden and being typed the dino shuts its eyes; with "show" on it peeks.
  const mood: DinoMood = done ? "fly" : focus === "password" && !show ? "shy" : focus ? "watch" : "idle";

  // Signed in: the dragon flies away and the app opens the moment it is gone (it was loaded while
  // the dragon took off). The timer is only a backstop in case the dragon never reports back.
  const opened = useRef(false);
  const openApp = useCallback(() => {
    if (opened.current) return;
    opened.current = true;
    router.replace(next);
  }, [router, next]);

  const card = useRef<HTMLFormElement>(null);
  const fail = (message: string) => {
    setError(message);
    setErrors((n) => n + 1);
    shake(card.current);
  };

  const signedIn = () => {
    setDone(true);
    setFocus(null);
    router.prefetch(next);
    window.setTimeout(openApp, 3000);
  };

  /** Face ID / fingerprint. The phone's prompt starts right from the tap, with options fetched ahead. */
  async function withPasskey() {
    if (busy || done || !pk) return;
    setError(null);
    setPkHint(false);
    const ready = pkOptions.current;
    pkOptions.current = null;
    setPkReady(false);
    if (!ready || Date.now() - ready.at > OPTIONS_USABLE) {
      // Too old to use (the button should have been waiting): fetch new ones for the next tap.
      void loadOptions();
      return;
    }
    let response: unknown;
    try {
      response = await askPhone(ready.options);
    } catch (e) {
      void loadOptions();
      // Closed the prompt, or this phone has no Our Baby sign-in yet: no red text, just how to set it up.
      if (cancelled(e)) return setPkHint(true);
      return fail(`${pk.title} didn't work here. Use your password.`);
    }
    setBusy(true);
    try {
      const res = await fetch("/api/auth/passkey/sign-in", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ response, keep }),
      });
      if (res.ok) return signedIn();
      const body = (await res.json().catch(() => null)) as { error?: string; forget?: string } | null;
      if (body?.forget) forgetOnPhone(body.forget);
      void loadOptions();
      fail(body?.error ?? "That sign-in didn't work. Try again, or use your password.");
    } catch {
      fail(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || done) return;
    setError(null);
    if (!email.trim() || !password) {
      fail("Enter your email and password.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/auth/sign-in", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password, keep }),
      });
      if (res.ok) {
        offerToSave(email.trim(), password);
        signedIn();
        return;
      }
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      fail(
        res.status === 429
          ? (body?.error ?? "Too many tries. Wait a moment and try again.")
          : "That email and password don't match.",
      );
    } catch {
      fail(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame dino={dino} cues={{ mood, look, errors }} onGone={openApp}>
      <form
        ref={card}
        onSubmit={submit}
        noValidate
        className={cardClass}
      >
        <h1 className="text-center font-display text-title text-ink">Welcome back</h1>
        <p className="mt-1 text-center text-callout text-muted">Sign in to Our Baby.</p>

        <label htmlFor="login-email" className="mt-6 block text-caption font-bold text-ink">
          Email
        </label>
        <div className="relative mt-1.5">
          <Mail className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" aria-hidden />
          <input
            id="login-email"
            type="email"
            name="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              setEmail(e.target.value);
              follow(e);
            }}
            onFocus={(e) => {
              setFocus("email");
              follow(e);
            }}
            onSelect={follow}
            onBlur={() => setFocus((f) => (f === "email" ? null : f))}
            placeholder="you@example.com"
            className={field}
          />
        </div>

        <label htmlFor="login-password" className="mt-4 block text-caption font-bold text-ink">
          Password
        </label>
        <div className="relative mt-1.5">
          <Lock className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" aria-hidden />
          <input
            id="login-password"
            type={show ? "text" : "password"}
            name="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              follow(e);
            }}
            onFocus={(e) => {
              setFocus("password");
              follow(e);
            }}
            onSelect={follow}
            onBlur={() => setFocus((f) => (f === "password" ? null : f))}
            className={cx(field, "pr-12")}
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            onMouseDown={(e) => e.preventDefault()}
            aria-label={show ? "Hide password" : "Show password"}
            aria-pressed={show}
            className="press absolute top-1/2 right-1.5 grid size-10 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-line/50 hover:text-ink"
          >
            {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
          </button>
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-caption font-semibold text-ink">
            <input
              type="checkbox"
              checked={keep}
              onChange={(e) => setKeep(e.target.checked)}
              className="size-4.5 accent-primary"
            />
            Keep me signed in
          </label>
          <button
            type="button"
            onClick={() => setHint((h) => !h)}
            aria-expanded={hint}
            className="text-caption font-bold text-primary hover:underline"
          >
            Forgot password?
          </button>
        </div>
        {hint && (
          <p className="mt-2 rounded-[12px] bg-sunk px-3.5 py-2.5 text-caption text-muted night:bg-raised">
            Ask a parent to reset it in Settings → Family &amp; sharing.
          </p>
        )}

        <Button type="submit" size="lg" block className="mt-5" disabled={busy || done}>
          {done ? "Welcome!" : busy ? "Signing in…" : "Sign in"}
        </Button>
        {pk && (
          <Button
            type="button"
            variant="secondary"
            size="lg"
            block
            className="mt-2.5"
            icon={<BioGlyph icon={pk.icon} className="size-5.5" />}
            disabled={busy || done || !pkReady}
            onClick={() => void withPasskey()}
          >
            Sign in with {pk.name}
          </Button>
        )}
        {pkHint && (
          <p className="mt-2.5 rounded-[12px] bg-sunk px-3.5 py-2.5 text-caption text-muted night:bg-raised">
            No {pk?.name} sign-in on this phone yet? Sign in with your password, then turn it on in Settings → Family &amp; sharing.
          </p>
        )}
        <p role="alert" className="min-h-5 pt-2 text-center text-caption font-semibold text-danger">
          {error}
        </p>

        <p className="mt-1 text-center text-caption text-muted">
          New here? Ask a parent for an invite link.
        </p>
      </form>
    </AuthFrame>
  );
}
