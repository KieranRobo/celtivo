import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  [
    "inline-flex cursor-pointer items-center justify-center gap-2 border-2 font-bold whitespace-nowrap no-underline transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-45",
  ],
  {
    variants: {
      variant: {
        /** The next thing to do. One per block. */
        primary:
          "border-trip-other bg-trip-other text-ink enabled:hover:border-trip-other-dark enabled:hover:bg-trip-other-dark [a]:hover:border-trip-other-dark [a]:hover:bg-trip-other-dark [a]:hover:text-ink",
        /** The same, on a bright block where yellow wouldn't stand out. */
        dark: "border-ink bg-ink text-neutral-100 enabled:hover:border-ink-raised enabled:hover:bg-ink-raised [a]:hover:border-ink-raised [a]:hover:bg-ink-raised [a]:hover:text-neutral-100",
        /** Something else you could do, on a dark block. */
        light:
          "border-neutral-100 bg-neutral-100 text-ink enabled:hover:border-neutral-300 enabled:hover:bg-neutral-300 [a]:hover:border-neutral-300 [a]:hover:bg-neutral-300 [a]:hover:text-ink",
        /** An outline in the colour of the text around it. */
        secondary:
          "border-current bg-transparent text-inherit enabled:hover:bg-current/10 [a]:hover:bg-current/10 [a]:hover:text-inherit",
        ghost:
          "border-transparent bg-transparent px-2 text-inherit underline underline-offset-4 enabled:hover:bg-current/10",
      },
      size: {
        md: "min-h-11 rounded-full px-4 text-[16px] leading-[1.2]",
        lg: "min-h-14 rounded-[18px] px-6 text-[18px] leading-[1.2]",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Render the child element (e.g. a `<Link>`) with button styling. */
    asChild?: boolean;
  };

export function Button({ className, variant, size, asChild = false, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      type={asChild ? undefined : (type ?? "button")}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
