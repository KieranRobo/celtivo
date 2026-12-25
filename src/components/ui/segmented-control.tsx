"use client";

import { RadioGroup } from "radix-ui";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

type SegmentedControlProps<T extends string> = Omit<
  ComponentProps<typeof RadioGroup.Root>,
  "value" | "defaultValue" | "onValueChange"
> & {
  options: readonly { value: T; label: string }[];
  value?: T;
  defaultValue?: T;
  onValueChange?: (value: T) => void;
};

/** A row of mutually exclusive options, built on Radix RadioGroup. */
export function SegmentedControl<T extends string>({
  options,
  className,
  onValueChange,
  ...props
}: SegmentedControlProps<T>) {
  return (
    <RadioGroup.Root
      orientation="horizontal"
      className={cn("inline-flex gap-1 self-start rounded-full border-2 border-ink p-1", className)}
      onValueChange={(value) => onValueChange?.(value as T)}
      {...props}
    >
      {options.map((option) => (
        <RadioGroup.Item
          key={option.value}
          value={option.value}
          className={cn(
            "min-h-10 cursor-pointer rounded-full border-0 bg-transparent px-5 text-[16px] font-bold text-ink transition-colors",
            "hover:bg-neutral-200",
            "data-[state=checked]:bg-ink data-[state=checked]:text-neutral-100",
          )}
        >
          {option.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
