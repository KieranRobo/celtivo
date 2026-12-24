import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

import { controlClasses } from "./input";

/** The browser's own select, which phones open as a full-size picker. */
export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(controlClasses, "cursor-pointer", className)} {...props} />;
}
