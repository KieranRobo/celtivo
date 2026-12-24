import { SparkleIcon } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Something Claude wrote, marked so it can't be mistaken for a fact from a booking. */
export function Note({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("m-0 flex gap-2 text-[14px] leading-[1.45] text-accent-800", className)}>
      <SparkleIcon size={14} className="mt-[3px] shrink-0 text-accent-600" aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}
