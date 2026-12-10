"use client";

import { Camera, ChevronRight, Copy, KeyRound, Link2, LogOut, Share, Smartphone, UserPlus, X } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useSession } from "@/components/auth/SessionProvider";
import { PasskeySettings } from "@/components/family/PasskeySettings";
import { CameraBadge, PersonAvatar, PhotoSheet } from "@/components/family/Photos";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { cx } from "@/components/ui/cx";
import { Segmented } from "@/components/ui/Segmented";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { Section } from "@/components/screens/shared";
import { api, signOut } from "@/lib/auth/client";
import { PASSWORD_MIN, ROLE_INFO, type FamilyDevice, type FamilyInvite, type FamilyMember, type FamilyView, type Role } from "@/lib/auth/shared";
import { useNow } from "@/lib/clock";
import { clearLocalLog, usePendingCount } from "@/lib/store";

const ROLE_OPTIONS = (["parent", "caregiver", "viewer"] as const).map((r) => ({ value: r, label: ROLE_INFO[r].label }));

function ago(t: number, now: number) {
  const m = Math.round((now - t) / 60_000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

function left(t: number, now: number) {
  const h = Math.ceil((t - now) / 3_600_000);
  return h <= 1 ? "less than an hour" : `${h} hours`;
}

function Note({ children }: { children: ReactNode }) {
  return <div className="rounded-[14px] bg-sunk px-3.5 py-3 text-caption text-muted night:bg-raised">{children}</div>;
}

/** A fresh one-time link: share sheet on phones, copy everywhere. */
function LinkResult({ url, note }: { url: string; note: ReactNode }) {
  const toast = useToast();
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  return (
    <div className="space-y-3">
      <input
        readOnly
        aria-label="Invite link"
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        className="block h-12 w-full truncate rounded-btn bg-sunk px-4 text-caption font-semibold text-ink outline-none ring-1 ring-inset ring-line night:bg-raised"
      />
      <div className={cx("grid gap-2.5", canShare ? "grid-cols-2" : "grid-cols-1")}>
        {canShare && (
          <Button
            icon={<Share className="size-4.5" />}
            onClick={() => void navigator.share({ title: "Our Baby", text: "Your invite to Our Baby", url }).catch(() => {})}
          >
            Share…
          </Button>
        )}
        <Button
          variant={canShare ? "secondary" : "primary"}
          icon={<Copy className="size-4.5" />}
          onClick={() =>
            void navigator.clipboard
              .writeText(url)
              .then(() => toast({ message: "Link copied" }))
              .catch(() => toast({ message: "Couldn't copy. Select the link and copy it." }))
          }
        >
          Copy link
        </Button>
      </div>
      <Note>{note}</Note>
    </div>
  );
}

function InviteSheet({ open, onClose, onMade }: { open: boolean; onClose: () => void; onMade: () => void }) {
  const { me } = useSession();
  const [role, setRole] = useState<Role>("caregiver");
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function make() {
    setBusy(true);
    setError(null);
    const r = await api<{ url: string }>("/api/family/invites", { method: "POST", body: { role } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setLink(r.data.url);
    onMade();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Invite someone"
      subtitle={`They choose their own password and who they are to ${me?.baby ?? "the baby"}.`}
      footer={
        link ? (
          <Button size="lg" block variant="secondary" onClick={onClose}>
            Done
          </Button>
        ) : (
          <Button size="lg" block icon={<Link2 className="size-5" />} disabled={busy} onClick={() => void make()}>
            {busy ? "Making the link…" : "Make invite link"}
          </Button>
        )
      }
    >
      {link ? (
        <LinkResult
          url={link}
          note={
            <>
              Works once, for 48 hours. Whoever opens it first joins as a <strong className="text-ink">{ROLE_INFO[role].label.toLowerCase()}</strong>,
              so send it only to them. You can cancel it in Family &amp; sharing.
            </>
          }
        />
      ) : (
        <div className="space-y-3">
          <Segmented<Role> size="lg" label="Role" value={role} onChange={setRole} options={ROLE_OPTIONS} />
          <Note>{ROLE_INFO[role].blurb}</Note>
          {error && (
            <p role="alert" className="text-caption font-semibold text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}

function DeviceRow({ d, here, now, onEnd }: { d: FamilyDevice; here: boolean; now: number; onEnd?: () => void }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Smartphone className="size-5 shrink-0 text-muted" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-callout font-bold text-ink">{d.device}</span>
        <span className="block truncate text-caption text-muted">
          {here ? "This device" : `Last used ${ago(d.lastSeenAt, now)}`} · signed in {ago(d.createdAt, now)}
        </span>
      </span>
      {onEnd && (
        <Button size="sm" variant="soft" onClick={onEnd}>
          Sign out
        </Button>
      )}
    </li>
  );
}

function MemberSheet({
  member,
  deviceId,
  onClose,
  onChanged,
  onPhoto,
}: {
  member: FamilyMember | null;
  deviceId: string;
  onClose: () => void;
  onChanged: () => void;
  /** Opens the picture sheet for this person. */
  onPhoto: (m: FamilyMember) => void;
}) {
  const toast = useToast();
  const now = useNow("minute");
  const [kept, setKept] = useState(member);
  if (member && member !== kept) setKept(member);
  const m = member ?? kept;
  const [confirm, setConfirm] = useState(false);
  const [reset, setReset] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastId, setLastId] = useState(m?.id);
  if (m?.id !== lastId) {
    setLastId(m?.id);
    setConfirm(false);
    setReset(null);
    setError(null);
  }
  if (!m) return null;

  const run = async (call: Promise<{ ok: boolean; error?: string }>, done?: string) => {
    setError(null);
    const r = await call;
    if (!r.ok) {
      setError(r.error ?? "That didn't work.");
      return false;
    }
    if (done) toast({ message: done });
    onChanged();
    return true;
  };

  return (
    <Sheet
      open={!!member}
      onClose={onClose}
      title={m.displayName}
      subtitle={[m.displayName !== m.name && m.name, m.email].filter(Boolean).join(" · ")}
      footer={
        confirm ? (
          <div className="grid grid-cols-2 gap-3">
            <Button size="lg" variant="secondary" onClick={() => setConfirm(false)}>
              Keep
            </Button>
            <Button
              size="lg"
              variant="danger"
              onClick={() =>
                void run(api(`/api/family/members/${m.id}`, { method: "DELETE" }), `${m.displayName} was removed`).then((ok) => ok && onClose())
              }
            >
              Remove
            </Button>
          </div>
        ) : (
          <Button size="lg" block variant="danger" onClick={() => setConfirm(true)}>
            Remove from Our Baby
          </Button>
        )
      }
    >
      <div className="space-y-5">
        {confirm && (
          <Note>
            {m.displayName} is signed out everywhere and can only come back with a new invite. Entries they logged keep their
            name.
          </Note>
        )}
        <div className="flex items-center gap-3">
          <PersonAvatar id={m.id} name={m.displayName} role={m.role} photo={m.photo} size={56} />
          <Button size="sm" variant="secondary" icon={<Camera className="size-4" />} onClick={() => onPhoto(m)}>
            {m.photo ? "Change picture" : "Add a picture"}
          </Button>
        </div>

        <div className="space-y-2">
          <p className="eyebrow">Role</p>
          <Segmented<Role>
            label={`Role for ${m.displayName}`}
            value={m.role}
            onChange={(role) => void run(api(`/api/family/members/${m.id}`, { method: "PATCH", body: { role } }), `${m.displayName} is now a ${ROLE_INFO[role].label.toLowerCase()}`)}
            options={ROLE_OPTIONS}
          />
          <p className="text-caption text-muted">{ROLE_INFO[m.role].blurb}</p>
        </div>

        <div>
          <p className="eyebrow">Signed-in devices</p>
          {m.devices.length ? (
            <ul className="divide-y divide-line/60">
              {m.devices.map((d) => (
                <DeviceRow
                  key={d.id}
                  d={d}
                  here={d.id === deviceId}
                  now={now}
                  onEnd={() => void run(api(`/api/family/devices/${d.id}`, { method: "DELETE" }), `Signed out ${d.device}`)}
                />
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-caption text-muted">Not signed in anywhere right now.</p>
          )}
        </div>

        <div className="space-y-2">
          <p className="eyebrow">Forgot their password?</p>
          {reset ? (
            <LinkResult url={reset} note={<>Send this to {m.displayName}. It works once, for 48 hours, and signs out their other devices.</>} />
          ) : (
            <Button
              block
              variant="secondary"
              icon={<KeyRound className="size-4.5" />}
              onClick={() =>
                void api<{ url: string }>(`/api/family/members/${m.id}/reset`, { method: "POST" }).then((r) => {
                  if (r.ok) {
                    setReset(r.data.url);
                    onChanged();
                  } else setError(r.error);
                })
              }
            >
              Make a password reset link
            </Button>
          )}
        </div>
        {error && (
          <p role="alert" className="text-caption font-semibold text-danger">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}

function PasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input =
    "block h-12 w-full rounded-btn bg-sunk px-4 text-body text-ink outline-none ring-1 ring-inset ring-transparent focus:ring-2 focus:ring-primary night:bg-raised";

  async function save() {
    if ([...next].length < PASSWORD_MIN) return setError(`Use at least ${PASSWORD_MIN} characters.`);
    setBusy(true);
    setError(null);
    const r = await api("/api/auth/password", { method: "POST", body: { current, next } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setCurrent("");
    setNext("");
    onClose();
    toast({ message: "Password changed. Your other devices were signed out." });
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Change password"
      footer={
        <Button size="lg" block disabled={busy || !current || !next} onClick={() => void save()}>
          {busy ? "Saving…" : "Save new password"}
        </Button>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="block text-caption font-bold text-ink">
          Current password
          <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={cx(input, "mt-1.5")} />
        </label>
        <label className="block text-caption font-bold text-ink">
          New password
          <input
            type="password"
            autoComplete="new-password"
            placeholder={`At least ${PASSWORD_MIN} characters`}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            className={cx(input, "mt-1.5 placeholder:text-muted/70")}
          />
        </label>
        <p role="alert" className="min-h-5 text-caption font-semibold text-danger">
          {error}
        </p>
      </form>
    </Sheet>
  );
}

function InviteRow({ inv, now, onCancel }: { inv: FamilyInvite; now: number; onCancel: () => void }) {
  const what = inv.kind === "reset" ? `Password reset for ${inv.forName ?? "someone"}` : `${ROLE_INFO[inv.role ?? "viewer"].label} invite`;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Link2 className="size-5 shrink-0 text-muted" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-callout font-bold text-ink">{what}</span>
        <span className="block truncate text-caption text-muted">
          Ends in {left(inv.expiresAt, now)}
          {inv.byName ? ` · made by ${inv.byName}` : ""}
        </span>
      </span>
      <button
        type="button"
        onClick={onCancel}
        aria-label={`Cancel the link: ${what}`}
        className="press grid size-10 place-items-center rounded-full text-muted hover:bg-sunk hover:text-danger"
      >
        <X className="size-5" />
      </button>
    </li>
  );
}

/** Settings → Family & sharing: who is signed in, the family, invites and devices. */
export function FamilySection() {
  const { me, refresh } = useSession();
  const toast = useToast();
  const now = useNow("minute");
  const [family, setFamily] = useState<FamilyView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [inviteKey, setInviteKey] = useState(0);
  const [password, setPassword] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [photoFor, setPhotoFor] = useState<{ key: number; open: boolean; id: string } | null>(null);
  const editPhoto = (id: string) => setPhotoFor((p) => ({ key: (p?.key ?? 0) + 1, open: true, id }));
  const [leaving, setLeaving] = useState(false);
  const waiting = usePendingCount();
  /** Signs out and forgets the family's log on this phone (a shared phone or computer keeps nothing). */
  const leave = async () => {
    clearLocalLog();
    await signOut();
  };

  const load = useCallback(async () => {
    const r = await api<FamilyView>("/api/family");
    if (r.ok) {
      setFamily(r.data);
      setError(null);
    } else setError(r.error);
  }, []);

  useEffect(() => {
    let live = true;
    void api<FamilyView>("/api/family").then((r) => {
      if (!live) return;
      if (r.ok) setFamily(r.data);
      else setError(r.error);
    });
    // Loaded while the connection was down: load again once it's back.
    const back = () => void load();
    window.addEventListener("online", back);
    return () => {
      live = false;
      window.removeEventListener("online", back);
    };
  }, [load]);

  const changed = () => {
    void load();
    void refresh();
  };

  const parent = me?.role === "parent";
  const mine = family?.members.find((m) => m.id === family.me);
  const member = family?.members.find((m) => m.id === selected) ?? null;

  return (
    <Section
      title="Family & sharing"
      id="family"
      action={
        parent && (
          <Button
            size="sm"
            variant="soft"
            icon={<UserPlus className="size-4" />}
            onClick={() => {
              setInviteKey((k) => k + 1);
              setInviting(true);
            }}
          >
            Invite
          </Button>
        )
      }
    >
      <Card className="p-4">
        {me ? (
          <>
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label={me.photo ? "Change your picture" : "Add your picture"}
                onClick={() => editPhoto(me.id)}
                className="press relative shrink-0 rounded-full"
              >
                <PersonAvatar id={me.id} name={me.displayName} role={me.role} photo={me.photo} size={52} />
                <CameraBadge className="-right-1 -bottom-1" />
              </button>
              <div className="min-w-0">
                <p className="truncate text-callout font-extrabold text-ink">{me.displayName}</p>
                <p className="truncate text-caption text-muted">
                  {me.displayName !== me.name && `${me.name} · `}
                  {ROLE_INFO[me.role].label} · {me.email}
                </p>
              </div>
            </div>
            <p className="mt-3 text-caption text-muted">
              You&apos;re signed in, so new entries and edits are labelled &ldquo;{me.displayName}&rdquo; and everyone can see who logged
              what.
            </p>
            <PasskeySettings className="mt-3" />
            <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)_auto] gap-2.5">
              <Button size="sm" variant="secondary" icon={<KeyRound className="size-4" />} onClick={() => setPassword(true)}>
                Change password
              </Button>
              <Button size="sm" variant="secondary" icon={<LogOut className="size-4" />} onClick={() => (waiting > 0 ? setLeaving(true) : void leave())}>
                Sign out
              </Button>
            </div>
          </>
        ) : (
          <div aria-busy className="flex items-center gap-3">
            <div className="skeleton size-10 rounded-full" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-3.5 w-32 rounded-full" />
              <div className="skeleton h-3 w-48 rounded-full" />
            </div>
          </div>
        )}
      </Card>

      <Card className="mt-3 px-4 py-2">
        <p className="eyebrow pt-2">People</p>
        {family ? (
          <ul className="divide-y divide-line/60">
            {family.members.map((m) => {
              const row = (
                <>
                  <PersonAvatar id={m.id} name={m.displayName} role={m.role} photo={m.photo} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-callout font-extrabold text-ink">
                      {m.displayName}
                      {m.id === family.me && <span className="font-bold text-muted"> · you</span>}
                    </span>
                    <span className="block truncate text-caption text-muted">
                      {m.displayName !== m.name && `${m.name} · `}
                      {ROLE_INFO[m.role].label}
                      {parent && ` · ${m.devices.length} device${m.devices.length === 1 ? "" : "s"}`}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={m.id}>
                  {parent && m.id !== family.me ? (
                    <button type="button" onClick={() => setSelected(m.id)} className="press flex w-full items-center gap-3 py-3 text-left">
                      {row}
                      <ChevronRight className="size-5 text-muted" aria-hidden />
                    </button>
                  ) : (
                    <div className="flex items-center gap-3 py-3">{row}</div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-3 text-caption text-muted">{error ?? "Loading the family…"}</p>
        )}
        {family && family.members.length === 1 && parent && (
          <p className="pb-3 text-caption text-muted">Only you so far. Invite the other parent, grandparents or a nanny.</p>
        )}
      </Card>

      {parent && family && family.invites.length > 0 && (
        <Card className="mt-3 px-4 py-2">
          <p className="eyebrow pt-2">Open links</p>
          <ul className="divide-y divide-line/60">
            {family.invites.map((inv) => (
              <InviteRow
                key={inv.id}
                inv={inv}
                now={now}
                onCancel={() =>
                  void api(`/api/family/invites/${inv.id}`, { method: "DELETE" }).then((r) => {
                    toast({ message: r.ok ? "Link cancelled. It no longer works." : r.error });
                    void load();
                  })
                }
              />
            ))}
          </ul>
        </Card>
      )}

      {mine && (
        <Card className="mt-3 px-4 py-2">
          <p className="eyebrow pt-2">Your devices</p>
          <ul className="divide-y divide-line/60">
            {mine.devices.map((d) => (
              <DeviceRow
                key={d.id}
                d={d}
                here={d.id === family?.deviceId}
                now={now}
                onEnd={
                  d.id === family?.deviceId
                    ? undefined
                    : () =>
                        void api(`/api/family/devices/${d.id}`, { method: "DELETE" }).then((r) => {
                          toast({ message: r.ok ? `Signed out ${d.device}` : r.error });
                          void load();
                        })
                }
              />
            ))}
          </ul>
        </Card>
      )}

      {parent && <InviteSheet key={inviteKey} open={inviting} onClose={() => setInviting(false)} onMade={() => void load()} />}
      {parent && family && (
        <MemberSheet
          member={member}
          deviceId={family.deviceId}
          onClose={() => setSelected(null)}
          onChanged={changed}
          onPhoto={(m) => editPhoto(m.id)}
        />
      )}
      {me && photoFor && <FamilyPhotoSheet me={me} family={family} state={photoFor} onClose={() => setPhotoFor((p) => p && { ...p, open: false })} onSaved={changed} />}
      <PasswordSheet open={password} onClose={() => setPassword(false)} />
      <Sheet
        open={leaving}
        onClose={() => setLeaving(false)}
        title="Sign out now?"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <Button size="lg" variant="secondary" onClick={() => setLeaving(false)}>
              Stay
            </Button>
            <Button size="lg" variant="danger" onClick={() => void leave()}>
              Sign out
            </Button>
          </div>
        }
      >
        <p className="text-callout text-muted">
          {waiting === 1 ? "1 change" : `${waiting} changes`} made on this phone {waiting === 1 ? "hasn't" : "haven't"} reached Our
          Baby&apos;s server yet. Signing out now loses {waiting === 1 ? "it" : "them"}. Stay, and {waiting === 1 ? "it goes" : "they go"}{" "}
          out once the connection is back.
        </p>
      </Sheet>
    </Section>
  );
}

/** The picture sheet for you (anyone) or for someone else (a parent). */
function FamilyPhotoSheet({
  me,
  family,
  state,
  onClose,
  onSaved,
}: {
  me: NonNullable<ReturnType<typeof useSession>["me"]>;
  family: FamilyView | null;
  state: { key: number; open: boolean; id: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const self = state.id === me.id;
  const who = self
    ? { id: me.id, displayName: me.displayName, role: me.role, photo: me.photo }
    : family?.members.find((m) => m.id === state.id);
  if (!who) return null;
  return (
    <PhotoSheet
      key={state.key}
      open={state.open}
      onClose={onClose}
      title={self ? "Your picture" : `${who.displayName}'s picture`}
      target={{ kind: "user", id: who.id }}
      version={who.photo}
      preview={<PersonAvatar id={who.id} name={who.displayName} role={who.role} photo={who.photo} size={160} />}
      onSaved={onSaved}
    />
  );
}
