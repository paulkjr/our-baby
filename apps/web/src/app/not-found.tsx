import Link from "next/link";
import { BabyDino } from "@/components/art/BabyDino";

export default function NotFound() {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <BabyDino size={96} sleepy />
      <h1 className="font-display mt-4 text-display text-ink">Wandered off the trail</h1>
      <p className="mt-2 max-w-[32ch] text-callout text-muted">This page doesn&apos;t exist. Let&apos;s head back to the clearing.</p>
      <Link
        href="/"
        className="press mt-6 inline-flex h-12 items-center rounded-btn bg-primary px-5 text-callout font-bold text-on-primary hover:bg-primary-hover"
      >
        Back to Home
      </Link>
    </div>
  );
}
