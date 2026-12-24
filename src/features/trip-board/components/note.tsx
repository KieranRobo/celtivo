import { SparkleIcon } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

/** Something Claude wrote, marked so it can't be mistaken for a fact from a booking. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 mt-1.5 flex gap-2 text-[15px] leading-[1.4]">
      <SparkleIcon size={15} weight="fill" className="mt-[3px] shrink-0" aria-label="AI note" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}
