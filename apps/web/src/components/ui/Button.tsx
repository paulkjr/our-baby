import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { cx } from "./cx";

export type ButtonVariant = "primary" | "secondary" | "soft" | "ghost" | "danger" | "measure";
export type ButtonSize = "lg" | "md" | "sm" | "icon";

const base =
  "press inline-flex shrink-0 items-center justify-center gap-2 font-bold select-none whitespace-nowrap disabled:pointer-events-none disabled:opacity-40";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-primary text-on-primary hover:bg-primary-hover shadow-[0_8px_18px_-8px_rgb(64_88_58/0.6)] night:shadow-none",
  secondary: "bg-surface text-ink ring-1 ring-inset ring-line hover:bg-sunk night:bg-raised",
  soft: "bg-sunk text-ink hover:bg-line/70",
  ghost: "text-primary hover:bg-sunk",
  danger: "bg-danger-tint text-danger hover:brightness-[0.97]",
  measure:
    "bg-measure text-on-measure hover:bg-measure-hover shadow-[0_8px_18px_-8px_rgb(160_83_45/0.55)] night:shadow-none",
};

const sizes: Record<ButtonSize, string> = {
  lg: "h-14 rounded-btn px-6 text-headline",
  md: "h-12 rounded-btn px-5 text-callout",
  sm: "h-10 rounded-[12px] px-3.5 text-caption",
  icon: "size-11 rounded-full",
};

interface Common {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  icon?: ReactNode;
}

export function buttonClass({ variant = "primary", size = "md", block }: Common, extra?: string) {
  return cx(base, variants[variant], sizes[size], block && "w-full", extra);
}

export function Button({
  variant,
  size,
  block,
  icon,
  className,
  children,
  type = "button",
  ...rest
}: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={buttonClass({ variant, size, block }, className)} {...rest}>
      {icon}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  block,
  icon,
  className,
  children,
  ...rest
}: Common & ComponentProps<typeof Link>) {
  return (
    <Link className={buttonClass({ variant, size, block }, className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
