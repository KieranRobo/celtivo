import Link from "next/link";

import { cn } from "@/lib/utils";

/** The Celtivo wordmark: a yellow "C" tile beside the name. */
export function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn(
        "inline-flex min-h-11 items-center gap-2.5 text-[22px] font-extrabold tracking-[-0.02em] text-neutral-100 no-underline hover:text-neutral-100",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-7 items-center justify-center rounded-[9px] bg-trip-other text-[17px] text-ink"
      >
        C
      </span>
      Celtivo
    </Link>
  );
}
