import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/** One of several things to pick, on a light block. `isOn` fills it in. */
export function ChoiceButton({
  isOn,
  className,
  ...props
}: ComponentProps<"button"> & { isOn: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      className={cn(
        "min-h-12 min-w-0 cursor-pointer rounded-2xl border-2 px-4 text-[17px] leading-[1.2] font-bold break-words disabled:cursor-not-allowed disabled:opacity-45",
        isOn
          ? "border-ink bg-ink text-neutral-100"
          : "border-neutral-600 bg-transparent text-ink enabled:hover:bg-neutral-200",
        className,
      )}
      {...props}
    />
  );
}
