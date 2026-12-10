"use client";

import type { ReactNode, RefObject } from "react";
import { ForestScene } from "@/components/art/ForestScene";
import { cx } from "@/components/ui/cx";
import { DinoMascot, type DinoCues } from "./DinoMascot";
import "./login.css";

/** -1 … 1: where the caret is across the field, measured from the dino's middle. */
export function caretLook(input: HTMLInputElement, dino: HTMLElement | null) {
  const style = getComputedStyle(input);
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx || !dino) return 0;
  ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const text = input.type === "password" ? "•".repeat(input.value.length) : input.value;
  const upto = text.slice(0, input.selectionStart ?? text.length);
  const r = input.getBoundingClientRect();
  const x = Math.min(r.right - 12, r.left + parseFloat(style.paddingLeft) + ctx.measureText(upto).width);
  const d = dino.getBoundingClientRect();
  return Math.max(-1, Math.min(1, (x - (d.left + d.width / 2)) / (r.width / 2)));
}

export const field =
  "block h-13 w-full rounded-btn bg-sunk pr-4 pl-11 text-body text-ink outline-none ring-1 ring-inset ring-transparent transition-shadow placeholder:text-muted/70 focus:ring-2 focus:ring-primary night:bg-raised";

export const card = "relative rounded-[28px] bg-surface px-5 pt-7 pb-5 shadow-raised ring-1 ring-line/60 sm:px-7";

/** Shakes the card after a mistake (skipped with reduced motion). */
export function shake(el: HTMLElement | null) {
  if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate([0, -10, 9, -7, 5, -3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 460, easing: "ease-out" });
}

/** The sign-in look: the app's sky and forest, with the little dragon peeking over the card. */
export function AuthFrame({
  dino,
  cues,
  onGone,
  children,
}: {
  dino: RefObject<HTMLDivElement | null>;
  cues: DinoCues;
  onGone?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="login-page relative isolate min-h-dvh overflow-hidden">
      {/* The forest from the app, kept at its own size: on wide screens mirrored copies continue it
          on both sides, so the edges meet without a seam. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 flex h-[min(30dvh,46vw,300px)] justify-center overflow-hidden">
        {[-2, -1, 0, 1, 2].map((i) => (
          <ForestScene key={i} sky={false} orb={i === 0} className={cx("aspect-[40/17] h-full w-auto shrink-0", i % 2 !== 0 && "-scale-x-100")} />
        ))}
      </div>
      <main className="mx-auto flex min-h-dvh w-full max-w-[420px] flex-col justify-center px-5 pt-[max(24px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]">
        <div className="relative mt-[170px]">
          <div ref={dino} className="absolute bottom-[calc(100%-40px)] left-1/2 h-[230px] w-[320px] -translate-x-1/2">
            <DinoMascot cues={cues} onGone={onGone} className="absolute inset-0" />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
