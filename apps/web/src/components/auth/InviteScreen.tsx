"use client";

import { Eye, EyeOff, Lock, Mail, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode, type SyntheticEvent } from "react";
import { PicturePicker, savePicture, usePicturePicker } from "@/components/family/Photos";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { cx } from "@/components/ui/cx";
import { api } from "@/lib/auth/client";
import { PASSWORD_MIN, RELATIONS, ROLE_INFO, type InviteView } from "@/lib/auth/shared";
import { AuthFrame, card, caretLook, field, shake } from "./AuthFrame";
import type { DinoMood } from "./DinoMascot";

type Focus = "relation" | "name" | "email" | "password" | null;

const DEAD: Record<Exclude<InviteView["state"], "ok">, { title: string; body: string }> = {
  unknown: { title: "This link doesn't work", body: "Check that the whole link was copied, or ask a parent for a new invite." },
  used: { title: "This link was already used", body: "If you made your account with it, just sign in. Otherwise ask a parent for a new invite." },
  expired: { title: "This link has expired", body: "Invite links work for 48 hours. Ask a parent to send you a new one." },
  revoked: { title: "This link was cancelled", body: "Ask a parent to send you a new invite." },
  limited: { title: "Too many tries", body: "Wait a few minutes, then open the link again." },
};

function PasswordField({
  id,
  value,
  onChange,
  show,
  onToggle,
  onFocus,
  onBlur,
  onFollow,
  autoComplete,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle: () => void;
  onFocus: () => void;
  onBlur: () => void;
  onFollow: (e: SyntheticEvent<HTMLInputElement>) => void;
  autoComplete: string;
}) {
  const long = [...value].length >= PASSWORD_MIN;
  return (
    <>
      <div className="relative mt-1.5">
        <Lock className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" aria-hidden />
        <input
          id={id}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={`At least ${PASSWORD_MIN} characters`}
          aria-describedby={`${id}-hint`}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            onFollow(e);
          }}
          onFocus={(e) => {
            onFocus();
            onFollow(e);
          }}
          onSelect={onFollow}
          onBlur={onBlur}
          className={cx(field, "pr-12")}
        />
        <button
          type="button"
          onClick={onToggle}
          onMouseDown={(e) => e.preventDefault()}
          aria-label={show ? "Hide password" : "Show password"}
          aria-pressed={show}
          className="press absolute top-1/2 right-1.5 grid size-10 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-line/50 hover:text-ink"
        >
          {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        </button>
      </div>
      <p id={`${id}-hint`} className={cx("mt-1.5 text-caption", long ? "font-semibold text-primary" : "text-muted")}>
        {long ? "Long enough." : `${[...value].length} of ${PASSWORD_MIN}. A short sentence is easy to remember.`}
      </p>
    </>
  );
}

function Keep({ keep, onChange }: { keep: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="mt-3.5 flex cursor-pointer items-center gap-2 text-caption font-semibold text-ink">
      <input type="checkbox" checked={keep} onChange={(e) => onChange(e.target.checked)} className="size-4.5 accent-primary" />
      Keep me signed in on this device
    </label>
  );
}

function Label({ htmlFor, children, className }: { htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <label htmlFor={htmlFor} className={cx("mt-4 block text-caption font-bold text-ink", className)}>
      {children}
    </label>
  );
}

export function InviteScreen() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const dino = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [view, setView] = useState<InviteView | null>(null);
  const [relation, setRelation] = useState("");
  const [own, setOwn] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [keep, setKeep] = useState(true);
  const [focus, setFocus] = useState<Focus>(null);
  const [look, setLook] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState(0);
  // After joining: the new person's id while they choose their picture.
  const [joined, setJoined] = useState<string | null>(null);
  const picker = usePicturePicker();

  // The token sits after the # in the link, so it never reaches a server log; it is read here.
  useEffect(() => {
    let live = true;
    const t = decodeURIComponent(window.location.hash.slice(1)).trim();
    void api<InviteView>("/api/invites/peek", { method: "POST", body: { token: t } }).then((r) => {
      if (!live) return;
      setToken(t);
      if (r.ok) {
        setView(r.data);
        if (r.data.state !== "ok") setErrors((n) => n + 1);
      } else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, []);

  const follow = (e: SyntheticEvent<HTMLInputElement>) => setLook(caretLook(e.currentTarget, dino.current));
  const blur = (f: Focus) => () => setFocus((cur) => (cur === f ? null : cur));
  const mood: DinoMood = done ? "fly" : joined ? "idle" : focus === "password" && !show ? "shy" : focus ? "watch" : "idle";

  const opened = useRef(false);
  const openApp = useCallback(() => {
    if (opened.current) return;
    opened.current = true;
    router.replace("/");
  }, [router]);

  const fail = (message: string) => {
    setError(message);
    setErrors((n) => n + 1);
    shake(form.current);
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || done || view?.state !== "ok" || !token) return;
    setError(null);
    const rel = relation.trim();
    if (view.kind === "join") {
      if (!rel) return fail(`Pick who you are to ${view.baby}.`);
      if (!name.trim()) return fail("Add your name.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return fail("That email doesn't look right.");
    }
    if ([...password].length < PASSWORD_MIN) return fail(`Use at least ${PASSWORD_MIN} characters.`);
    setBusy(true);
    const r = await api<{ id: string }>("/api/invites/accept", {
      method: "POST",
      body: view.kind === "join" ? { token, relation: rel, name: name.trim(), email: email.trim(), password, keep } : { token, password, keep },
    });
    setBusy(false);
    if (!r.ok) return fail(r.error);
    setFocus(null);
    router.prefetch("/");
    // New people choose a picture first; a password reset goes straight in.
    if (view.kind === "join") setJoined(r.data.id);
    else fly();
  }

  function fly() {
    setDone(true);
    window.setTimeout(openApp, 3000);
  }

  async function savePictureAndGo() {
    if (busy || done || !joined) return;
    if (!picker.chosen) {
      picker.setError("Choose a photo or pick one of the pictures.");
      setErrors((n) => n + 1);
      return;
    }
    setBusy(true);
    const ok = await savePicture(picker, { kind: "user", id: joined });
    setBusy(false);
    if (ok) fly();
    else setErrors((n) => n + 1);
  }

  let body: ReactNode;
  if (!view) {
    body = (
      <div className={card} aria-busy={!error}>
        <h1 className="text-center font-display text-title text-ink">{error ? "Can't open this invite" : "Opening your invite…"}</h1>
        <p role="alert" className="mt-2 text-center text-callout text-muted">
          {error ?? " "}
        </p>
        {!error && <div className="skeleton mx-auto mt-4 h-13 w-full rounded-btn" />}
      </div>
    );
  } else if (joined) {
    body = (
      <div className={card}>
        <h1 className="text-center font-display text-title text-ink">Add your picture</h1>
        <p className="mt-1 text-center text-callout text-muted">
          Welcome, {relation.trim() || name.trim()}! Everyone sees it next to what you log for {view.baby}.
        </p>
        <div className="mt-4">
          <PicturePicker
            picker={picker}
            size={128}
            photoButton
            preview={
              <span className="grid size-full place-items-center rounded-full border-2 border-dashed border-line text-muted">
                <UserRound className="size-12" strokeWidth={1.5} />
              </span>
            }
          />
        </div>
        <Button size="lg" block className="mt-5" disabled={busy || done || !picker.chosen} onClick={() => void savePictureAndGo()}>
          {done ? "Welcome!" : busy ? "Saving…" : "Continue"}
        </Button>
      </div>
    );
  } else if (view.state !== "ok") {
    const dead = DEAD[view.state];
    body = (
      <div className={card}>
        <h1 className="text-center font-display text-title text-ink">{dead.title}</h1>
        <p className="mt-2 text-center text-callout text-muted">{dead.body}</p>
        <ButtonLink href="/login" size="lg" block className="mt-5">
          Go to sign in
        </ButtonLink>
      </div>
    );
  } else {
    const join = view.kind === "join";
    const choices = join ? RELATIONS[view.role] : [];
    body = (
      <form ref={form} onSubmit={submit} noValidate className={card}>
        <h1 className="text-center font-display text-title text-ink">{join ? "Join Our Baby" : "Choose a new password"}</h1>
        <p className="mt-1 text-center text-callout text-muted">
          {join ? (
            <>
              {view.invitedBy ?? "A parent"} invited you as a <strong className="text-ink">{ROLE_INFO[view.role].label.toLowerCase()}</strong>.{" "}
              {ROLE_INFO[view.role].blurb}
            </>
          ) : (
            <>For {view.name}. Your other devices will be signed out.</>
          )}
        </p>
        {view.signedInAs && (
          <p className="mt-3 rounded-[12px] bg-sunk px-3.5 py-2.5 text-caption text-muted night:bg-raised">
            {view.signedInAs} is signed in on this device. Continuing signs them out here.
          </p>
        )}

        {join && (
          <>
            <fieldset className="mt-5">
              <legend className="text-caption font-bold text-ink">Who are you to {view.baby}?</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {choices.map((c) => (
                  <Chip
                    key={c}
                    selected={!own && relation === c}
                    onClick={() => {
                      setOwn(false);
                      setRelation(c);
                    }}
                  >
                    {c}
                  </Chip>
                ))}
                <Chip
                  selected={own}
                  onClick={() => {
                    setOwn(true);
                    setRelation("");
                  }}
                >
                  My own words
                </Chip>
              </div>
              {own && (
                <input
                  aria-label={`Who you are to ${view.baby}, in your own words`}
                  autoFocus
                  maxLength={30}
                  value={relation}
                  onChange={(e) => {
                    setRelation(e.target.value);
                    follow(e);
                  }}
                  onFocus={(e) => {
                    setFocus("relation");
                    follow(e);
                  }}
                  onBlur={blur("relation")}
                  placeholder="e.g. Grandpa Joe, Tía Lupe"
                  className={cx(field, "mt-2 pl-4")}
                />
              )}
              <p className="mt-1.5 text-caption text-muted">This is the name on everything you log.</p>
            </fieldset>

            <Label htmlFor="invite-name">Your name</Label>
            <div className="relative mt-1.5">
              <UserRound className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" aria-hidden />
              <input
                id="invite-name"
                autoComplete="given-name"
                maxLength={40}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  follow(e);
                }}
                onFocus={(e) => {
                  setFocus("name");
                  follow(e);
                }}
                onSelect={follow}
                onBlur={blur("name")}
                placeholder="First name"
                className={field}
              />
            </div>

            <Label htmlFor="invite-email">Email</Label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" aria-hidden />
              <input
                id="invite-email"
                type="email"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  follow(e);
                }}
                onFocus={(e) => {
                  setFocus("email");
                  follow(e);
                }}
                onSelect={follow}
                onBlur={blur("email")}
                placeholder="you@example.com"
                className={field}
              />
            </div>
          </>
        )}

        <Label htmlFor="invite-password">{join ? "Choose a password" : "New password"}</Label>
        <PasswordField
          id="invite-password"
          value={password}
          onChange={setPassword}
          show={show}
          onToggle={() => setShow((s) => !s)}
          onFocus={() => setFocus("password")}
          onBlur={blur("password")}
          onFollow={follow}
          autoComplete="new-password"
        />
        <Keep keep={keep} onChange={setKeep} />

        <Button type="submit" size="lg" block className="mt-5" disabled={busy || done}>
          {done ? "Welcome!" : busy ? (join ? "Joining…" : "Saving…") : join ? "Join Our Baby" : "Save and sign in"}
        </Button>
        <p role="alert" className="min-h-5 pt-2 text-center text-caption font-semibold text-danger">
          {error}
        </p>
        <p className="mt-1 text-center text-caption text-muted">
          Already have an account?{" "}
          <Link href="/login" className="font-bold text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    );
  }

  return (
    <AuthFrame dino={dino} cues={{ mood, look, errors }} onGone={openApp}>
      {body}
    </AuthFrame>
  );
}
