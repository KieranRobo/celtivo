import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/** The look shared by every text-like control. */
export const controlClasses = cn(
  "min-h-12 w-full rounded-[16px] border-2 border-ink bg-neutral-100 px-4 py-2 text-[17px] font-medium text-ink transition-colors",
  "placeholder:text-neutral-700",
  "aria-invalid:border-danger-600",
  "disabled:cursor-not-allowed disabled:opacity-45",
);

export function Input({ className, type = "text", ...props }: ComponentProps<"input">) {
  return <input type={type} className={cn(controlClasses, className)} {...props} />;
}
