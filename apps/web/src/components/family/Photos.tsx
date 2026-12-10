"use client";

import { Camera, ImagePlus, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type Dispatch, type KeyboardEvent, type PointerEvent, type ReactNode, type SetStateAction } from "react";
import { BabyDino } from "@/components/art/BabyDino";
import { useSession } from "@/components/auth/SessionProvider";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { api, putPhoto } from "@/lib/auth/client";
import { photoUrl, type Role } from "@/lib/auth/shared";
import { clampCrop, placement, sourceSquare, START, ZOOM_MAX, zoomAt, type Crop } from "@/lib/photo-crop";

export type PhotoTarget = { kind: "baby" } | { kind: "user"; id: string };

/** Size of the saved picture, in pixels (square). */
const OUT = 512;

/** A round picture, or `fallback` while there is none (or it fails to load). */
function RoundPhoto({ src, size, fallback, className }: { src: string | null; size: number; fallback: ReactNode; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) return <>{fallback}</>;
  return (
    // A same-origin API address that needs the sign-in cookie, so not next/image.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      draggable={false}
      onError={() => setBroken(src)}
      style={{ width: size, height: size }}
      className={cx("shrink-0 rounded-full object-cover", className)}
    />
  );
}

/** A person's picture, or their initial on the role colour. */
export function PersonAvatar({
  id,
  name,
  role,
  photo,
  size = 40,
}: {
  id: string;
  name: string;
  role: Role;
  photo: string | null;
  size?: number;
}) {
  return (
    <RoundPhoto
      src={photo ? photoUrl({ kind: "user", id }, photo) : null}
      size={size}
      fallback={
        <span
          aria-hidden
          style={{ width: size, height: size, fontSize: Math.round(size * 0.45) }}
          className={cx(
            "grid shrink-0 place-items-center rounded-full font-display leading-none text-on-primary",
            role === "parent" ? "bg-primary" : "bg-warm",
          )}
        >
          {[...name][0]?.toUpperCase() ?? "?"}
        </span>
      }
    />
  );
}

/** The baby's picture (shared with everyone signed in), or the little dragon (or `fallback`). */
export function BabyAvatar({ size, dinoSize = size, fallback }: { size: number; dinoSize?: number; fallback?: ReactNode }) {
  const { me } = useSession();
  const version = me?.babyPhoto ?? null;
  return (
    <RoundPhoto
      src={version ? photoUrl({ kind: "baby" }, version) : null}
      size={size}
      fallback={fallback ?? <BabyDino size={dinoSize} />}
    />
  );
}

/** The little camera on a picture you can change. */
export function CameraBadge({ big, className }: { big?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        "absolute grid place-items-center rounded-full bg-primary text-on-primary ring-2 ring-surface",
        big ? "size-10" : "size-7",
        className,
      )}
    >
      <Camera className={big ? "size-5" : "size-3.5"} strokeWidth={2.5} />
    </span>
  );
}

interface Picked {
  url: string;
  img: HTMLImageElement;
  w: number;
  h: number;
}

/** Ready-made pictures for anyone who'd rather not use a photo (original drawings in public/avatars). */
export const PRESETS = [
  { id: "fox", label: "Fox" },
  { id: "bear", label: "Bear" },
  { id: "owl", label: "Owl" },
  { id: "bunny", label: "Bunny" },
  { id: "dino", label: "Dino" },
] as const;
export type PresetId = (typeof PRESETS)[number]["id"];
const presetSrc = (id: PresetId) => `/avatars/${id}.svg`;

const pathOf = (t: PhotoTarget) => (t.kind === "baby" ? "/api/photos/baby" : `/api/photos/user/${encodeURIComponent(t.id)}`);

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
  } catch {
    return null;
  }
  return img.naturalWidth && img.naturalHeight ? img : null;
}

/** Draws a square of `img` into a 512 px JPEG. Only this goes to the server: never the original
 *  file, so the phone's location data and the full-size picture stay on the phone. */
function squareJpeg(img: HTMLImageElement, sx: number, sy: number, side: number): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = OUT;
  canvas.height = OUT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, OUT, OUT);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, side, side, 0, 0, OUT, OUT);
  return new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.88));
}

/** The square frame: drag to move, pinch / wheel / slider to zoom. */
function Cropper({ picked, crop, setCrop }: { picked: Picked; crop: Crop; setCrop: Dispatch<SetStateAction<Crop>> }) {
  const box = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const { w, h } = picked;

  // Wheel / trackpad pinch zoom. Not React's onWheel: that one can't stop the sheet scrolling.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width - 0.5;
      const fy = (e.clientY - r.top) / r.height - 0.5;
      const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
      setCrop((c) => zoomAt(w, h, c, c.z * k, fx, fy));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [w, h, setCrop]);

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Not every pointer can be captured; dragging still works while it stays on the frame.
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const map = pointers.current;
    const prev = map.get(e.pointerId);
    if (!prev) return;
    const r = e.currentTarget.getBoundingClientRect();
    const others = [...map.entries()].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    const next = { x: e.clientX, y: e.clientY };
    map.set(e.pointerId, next);
    if (others.length === 0) {
      const dx = (next.x - prev.x) / r.width;
      const dy = (next.y - prev.y) / r.height;
      setCrop((c) => clampCrop(w, h, { ...c, x: c.x + dx, y: c.y + dy }));
      return;
    }
    // Two fingers: zoom by how far apart they moved, around the point between them, and follow that point.
    const o = others[0];
    const before = Math.hypot(prev.x - o.x, prev.y - o.y);
    const after = Math.hypot(next.x - o.x, next.y - o.y);
    if (before < 1) return;
    const mid0 = { x: (prev.x + o.x) / 2, y: (prev.y + o.y) / 2 };
    const mid1 = { x: (next.x + o.x) / 2, y: (next.y + o.y) / 2 };
    const fx = (mid0.x - r.left) / r.width - 0.5;
    const fy = (mid0.y - r.top) / r.height - 0.5;
    const dx = (mid1.x - mid0.x) / r.width;
    const dy = (mid1.y - mid0.y) / r.height;
    setCrop((c) => {
      const zoomed = zoomAt(w, h, c, (c.z * after) / before, fx, fy);
      return clampCrop(w, h, { ...zoomed, x: zoomed.x + dx, y: zoomed.y + dy });
    });
  };

  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = 0.03;
    const move: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (move[e.key]) {
      e.preventDefault();
      const [dx, dy] = move[e.key];
      setCrop(clampCrop(w, h, { ...crop, x: crop.x + dx, y: crop.y + dy }));
    } else if (e.key === "+" || e.key === "=") setCrop(zoomAt(w, h, crop, crop.z * 1.15));
    else if (e.key === "-") setCrop(zoomAt(w, h, crop, crop.z / 1.15));
  };

  const p = placement(w, h, crop);
  const style: CSSProperties = {
    position: "absolute",
    left: `${p.left * 100}%`,
    top: `${p.top * 100}%`,
    width: `${p.width * 100}%`,
    height: `${p.height * 100}%`,
    maxWidth: "none",
  };

  return (
    <div className="space-y-4">
      <div
        ref={box}
        role="group"
        tabIndex={0}
        aria-label="Picture frame. Drag to move the picture; pinch, or use the slider, to zoom. Arrow keys move it."
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
        className="relative mx-auto aspect-square w-full max-w-[340px] cursor-grab touch-none overflow-hidden rounded-card bg-[#1b1f1a] outline-none select-none focus-visible:ring-4 focus-visible:ring-primary/40 active:cursor-grabbing"
      >
        {/* A local preview of the chosen file (an object URL), never sent anywhere. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={picked.url} alt="" draggable={false} style={style} className="pointer-events-none" />
        <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(10_12_10/0.55)] ring-2 ring-white/85" />
      </div>
      <div className="mx-auto flex max-w-[340px] items-center gap-2">
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => setCrop(zoomAt(w, h, crop, crop.z / 1.25))}
          className="press grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-sunk hover:text-ink"
        >
          <ZoomOut className="size-5" />
        </button>
        <input
          type="range"
          aria-label="Zoom"
          min={1}
          max={ZOOM_MAX}
          step={0.01}
          value={crop.z}
          onChange={(e) => setCrop(zoomAt(w, h, crop, Number(e.currentTarget.value)))}
          className="h-11 min-w-0 flex-1 accent-[var(--color-primary)]"
        />
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => setCrop(zoomAt(w, h, crop, crop.z * 1.25))}
          className="press grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-sunk hover:text-ink"
        >
          <ZoomIn className="size-5" />
        </button>
      </div>
      <p className="text-center text-caption text-muted">Drag to move it. Pinch or slide to zoom.</p>
    </div>
  );
}

/**
 * State for choosing a picture: a photo from the phone (then framed in the
 * circle) or one of the ready-made ones. Render `fileInput` somewhere.
 */
export function usePicturePicker() {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [crop, setCrop] = useState<Crop>(START);
  const [preset, setPreset] = useState<PresetId | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Let go of the local preview when it's replaced or the picker goes away.
  useEffect(
    () => () => {
      if (picked) URL.revokeObjectURL(picked.url);
    },
    [picked],
  );

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const url = URL.createObjectURL(file);
    const img = await loadImage(url);
    if (!img) {
      URL.revokeObjectURL(url);
      setError("That photo can't be opened here. Try a JPEG or PNG, a screenshot of it, or pick one below.");
      return;
    }
    setPicked({ url, img, w: img.naturalWidth, h: img.naturalHeight });
    setPreset(null);
    setCrop(START);
  };

  const fileInput = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      hidden
      onChange={(e) => {
        const file = e.currentTarget.files?.[0];
        // Cleared so picking the same file again still counts as a change.
        e.currentTarget.value = "";
        void onFile(file);
      }}
    />
  );

  /** The chosen picture as a 512 px JPEG, or null (with `error` set). */
  const jpeg = async (): Promise<Blob | null> => {
    let blob: Blob | null = null;
    if (picked) {
      const sq = sourceSquare(picked.w, picked.h, crop);
      blob = await squareJpeg(picked.img, sq.sx, sq.sy, sq.side);
    } else if (preset) {
      const img = await loadImage(presetSrc(preset));
      if (img) blob = await squareJpeg(img, 0, 0, Math.min(img.naturalWidth, img.naturalHeight));
    }
    if (!blob) setError("This browser couldn't make the picture. Try again.");
    return blob;
  };

  return {
    fileInput,
    picked,
    crop,
    setCrop,
    preset,
    pickPreset: (id: PresetId) => {
      setPreset(id);
      setPicked(null);
      setError(null);
    },
    choose: () => input.current?.click(),
    chosen: !!picked || !!preset,
    error,
    setError,
    jpeg,
  };
}

export type PicturePickerState = ReturnType<typeof usePicturePicker>;

/** The big round preview (tap: choose a photo) or the framing view, then the ready-made pictures. */
export function PicturePicker({
  picker,
  preview,
  size = 160,
  presets = true,
  photoButton = false,
}: {
  picker: PicturePickerState;
  /** What shows before anything is chosen (the current picture, initial or dragon). */
  preview: ReactNode;
  size?: number;
  presets?: boolean;
  /** Also a "Choose a photo" button under the preview (when there's no footer with one). */
  photoButton?: boolean;
}) {
  const p = picker;
  return (
    <>
      {p.fileInput}
      {p.picked ? (
        <Cropper picked={p.picked} crop={p.crop} setCrop={p.setCrop} />
      ) : (
        <button
          type="button"
          onClick={p.choose}
          aria-label="Choose a photo"
          style={{ width: size, height: size }}
          className="press relative mx-auto my-1 grid place-items-center rounded-full bg-sunk night:bg-raised"
        >
          {p.preset ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={presetSrc(p.preset)} alt="" width={size} height={size} draggable={false} className="rounded-full" />
          ) : (
            preview
          )}
          <CameraBadge big className="right-1 bottom-1" />
        </button>
      )}
      {photoButton && (
        <div className="mt-3 flex justify-center">
          <Button size="sm" variant="secondary" icon={<ImagePlus className="size-4 shrink-0" />} onClick={p.choose}>
            {p.picked ? "Another photo" : "Choose a photo"}
          </Button>
        </div>
      )}
      {presets && (
        <div className="mt-4">
          <p className="text-center text-caption font-bold text-muted">Or pick one</p>
          <div className="mt-2 flex justify-center gap-2.5">
            {PRESETS.map((x) => {
              const on = p.preset === x.id;
              return (
                <button
                  key={x.id}
                  type="button"
                  aria-label={x.label}
                  aria-pressed={on}
                  onClick={() => p.pickPreset(x.id)}
                  className={cx(
                    "press size-12 shrink-0 rounded-full ring-offset-2 ring-offset-surface",
                    on ? "ring-3 ring-primary" : "ring-1 ring-line hover:ring-2 hover:ring-primary/50",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={presetSrc(x.id)} alt="" width={48} height={48} draggable={false} className="size-12 rounded-full" />
                </button>
              );
            })}
          </div>
        </div>
      )}
      {p.error && (
        <p role="alert" className="mt-3 text-center text-caption font-semibold text-danger">
          {p.error}
        </p>
      )}
    </>
  );
}

/** Saves the picker's choice as `target`'s picture. */
export async function savePicture(picker: PicturePickerState, target: PhotoTarget): Promise<boolean> {
  picker.setError(null);
  const jpeg = await picker.jpeg();
  if (!jpeg) return false;
  const r = await putPhoto(pathOf(target), jpeg);
  if (!r.ok) picker.setError(r.error);
  return r.ok;
}

/**
 * Change a picture: choose a photo (or take one, on a phone) and frame it in the
 * circle, or pick a ready-made one (people only), then save. Or remove the
 * picture. Give it a new `key` each time it opens.
 */
export function PhotoSheet({
  open,
  onClose,
  title,
  target,
  version,
  preview,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  target: PhotoTarget;
  /** The current picture's version, or null when there is none. */
  version: string | null;
  /** The current picture (or initial / dragon), shown big before anything new is chosen. */
  preview: ReactNode;
  onSaved: () => void;
}) {
  const toast = useToast();
  const picker = usePicturePicker();
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!picker.chosen || busy) return;
    setBusy(true);
    const ok = await savePicture(picker, target);
    setBusy(false);
    if (!ok) return;
    toast({ message: "Picture saved" });
    onSaved();
    onClose();
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    picker.setError(null);
    const r = await api(pathOf(target), { method: "DELETE" });
    setBusy(false);
    if (!r.ok) {
      picker.setError(r.error);
      return;
    }
    toast({ message: "Picture removed" });
    onSaved();
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle={picker.picked ? "Frame it in the circle" : "Everyone in the family sees it"}
      footer={
        picker.chosen ? (
          <div className="grid grid-cols-2 gap-3">
            <Button size="lg" variant="secondary" onClick={picker.choose} disabled={busy}>
              {picker.picked ? "Another photo" : "Use a photo"}
            </Button>
            <Button size="lg" onClick={() => void save()} disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </div>
        ) : (
          <Button size="lg" block icon={<ImagePlus className="size-5 shrink-0" />} onClick={picker.choose} disabled={busy}>
            Choose a photo
          </Button>
        )
      }
    >
      <PicturePicker picker={picker} preview={preview} presets={target.kind === "user"} />
      {!picker.chosen && version && (
        <div className="mt-4 flex justify-center">
          <Button size="sm" variant="danger" icon={<Trash2 className="size-4 shrink-0" />} onClick={() => void remove()} disabled={busy}>
            Remove picture
          </Button>
        </div>
      )}
    </Sheet>
  );
}
