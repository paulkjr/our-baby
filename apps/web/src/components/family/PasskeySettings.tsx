"use client";

import { Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { BioGlyph } from "@/components/auth/BioGlyph";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/auth/client";
import {
  alreadyOn,
  bio,
  canPasskey,
  cancelled,
  forgetOnPhone,
  makeOnPhone,
  rememberThisPhone,
  thisPhonesPasskey,
  type AddOptions,
  type Bio,
} from "@/lib/auth/passkey";
import { useNow } from "@/lib/clock";

interface PasskeyView {
  id: string;
  device: string;
  createdAt: number;
  lastUsedAt: number | null;
}

function ago(t: number, now: number) {
  const m = Math.round((now - t) / 60_000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** Settings → your card: "Face ID sign-in", opening the sheet that turns it on for this phone. */
export function PasskeySettings({ className }: { className?: string }) {
  const [b, setB] = useState<Bio | null>(null);
  const [supported, setSupported] = useState(false);
  const [list, setList] = useState<PasskeyView[] | null>(null);
  const [open, setOpen] = useState(false);
  const [sheetKey, setSheetKey] = useState(0);

  useEffect(() => {
    // What the phone calls it and whether it can, known only in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setB(bio());
    setSupported(canPasskey());
    void api<{ passkeys: PasskeyView[] }>("/api/auth/passkeys").then((r) => {
      if (r.ok) setList(r.data.passkeys);
    });
  }, []);

  if (!b) return null;
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        block
        className={className}
        icon={<BioGlyph icon={b.icon} className="size-4.5" />}
        onClick={() => {
          setSheetKey((k) => k + 1);
          setOpen(true);
        }}
      >
        {b.title} sign-in{list ? (list.length ? " · On" : " · Off") : ""}
      </Button>
      <PasskeySheet key={sheetKey} open={open} onClose={() => setOpen(false)} b={b} supported={supported} list={list ?? []} onList={setList} />
    </>
  );
}

function PasskeySheet({
  open,
  onClose,
  b,
  supported,
  list,
  onList,
}: {
  open: boolean;
  onClose: () => void;
  b: Bio;
  supported: boolean;
  list: PasskeyView[];
  onList: (l: PasskeyView[]) => void;
}) {
  const toast = useToast();
  const now = useNow("minute");
  /** start → password (asked again before something lasting) → ready (the tap that opens Face ID). */
  const [step, setStep] = useState<"start" | "password" | "ready">("start");
  const [password, setPassword] = useState("");
  const [options, setOptions] = useState<AddOptions | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [here, setHere] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHere(thisPhonesPasskey());
  }, []);

  async function check() {
    if (!password) return setError("Enter your password.");
    setBusy(true);
    setError(null);
    const r = await api<{ options: AddOptions }>("/api/auth/passkeys", { method: "POST", body: { action: "options", password } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setPassword("");
    setOptions(r.data.options);
    setStep("ready");
  }

  /** Straight from the tap, so the phone opens Face ID / fingerprint right away. */
  async function make() {
    if (!options || busy) return;
    setError(null);
    let response: { id: string };
    try {
      response = await makeOnPhone(options);
    } catch (e) {
      if (alreadyOn(e)) {
        setOptions(null);
        setStep("start");
        return setError(`${b.title} sign-in is already on for this phone.`);
      }
      if (cancelled(e)) return; // Closed the prompt: the button is still there to try again.
      return setError(`${b.title} couldn't be turned on here. Try again later, or keep using your password.`);
    }
    setBusy(true);
    const r = await api<{ passkeys: PasskeyView[] }>("/api/auth/passkeys", { method: "POST", body: { action: "add", response } });
    setBusy(false);
    setOptions(null);
    setStep("start");
    if (!r.ok) return setError(r.error);
    rememberThisPhone(response.id);
    setHere(response.id);
    onList(r.data.passkeys);
    toast({ message: `${b.title} sign-in is on for this phone.` });
  }

  async function remove(id: string) {
    setError(null);
    const r = await api<{ passkeys: PasskeyView[] }>("/api/auth/passkeys", { method: "POST", body: { action: "remove", id } });
    if (!r.ok) return setError(r.error);
    if (id === here) {
      rememberThisPhone(null);
      setHere(null);
    }
    // The phone can drop it from its keychain too (where it supports that).
    forgetOnPhone(id);
    onList(r.data.passkeys);
    toast({ message: "Removed. That phone signs in with the password again." });
  }

  const input =
    "mt-1.5 block h-12 w-full rounded-btn bg-sunk px-4 text-body text-ink outline-none ring-1 ring-inset ring-transparent focus:ring-2 focus:ring-primary night:bg-raised";

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`${b.title} sign-in`}
      footer={
        !supported ? null : step === "start" ? (
          <Button size="lg" block icon={<BioGlyph icon={b.icon} className="size-5.5" />} onClick={() => setStep("password")}>
            Turn on {b.name} for this phone
          </Button>
        ) : step === "password" ? (
          <Button size="lg" block disabled={busy || !password} onClick={() => void check()}>
            {busy ? "Checking…" : "Continue"}
          </Button>
        ) : (
          <Button size="lg" block disabled={busy} icon={<BioGlyph icon={b.icon} className="size-5.5" />} onClick={() => void make()}>
            {busy ? "Saving…" : `Use ${b.name} now`}
          </Button>
        )
      }
    >
      <p className="text-callout text-muted">
        Sign in with {b.name} instead of typing your password. Your face or fingerprint never leaves your phone; Our Baby only gets a
        key that proves it&apos;s you.
      </p>

      {!supported && (
        <p className="mt-3 rounded-[12px] bg-sunk px-3.5 py-2.5 text-caption text-muted night:bg-raised">
          This browser can&apos;t do {b.name} sign-in. Open Our Baby in Safari on an iPhone, or Chrome on Android.
        </p>
      )}

      {step === "password" && (
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void check();
          }}
        >
          <label className="block text-caption font-bold text-ink">
            Your password, to make sure it&apos;s you
            <input
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={input}
            />
          </label>
        </form>
      )}
      {step === "ready" && (
        <p className="mt-4 rounded-[12px] bg-care-tint px-3.5 py-2.5 text-callout font-semibold text-primary">
          Password checked. Now tap below and confirm with {b.name}.
        </p>
      )}

      <p role="alert" className="min-h-5 pt-2 text-caption font-semibold text-danger">
        {error}
      </p>

      {list.length > 0 && (
        <>
          <p className="eyebrow mt-1">Set up on</p>
          <ul className="divide-y divide-line/60">
            {list.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                <Smartphone className="size-5 shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-callout font-bold text-ink">{p.id === here ? "This phone" : p.device}</span>
                  <span className="block truncate text-caption text-muted">
                    Added {ago(p.createdAt, now)}
                    {p.lastUsedAt ? ` · last used ${ago(p.lastUsedAt, now)}` : " · not used yet"}
                  </span>
                </span>
                <Button size="sm" variant="soft" onClick={() => void remove(p.id)}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
