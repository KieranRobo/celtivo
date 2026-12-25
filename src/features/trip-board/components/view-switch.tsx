"use client";

import { RadioGroup } from "radix-ui";

const VIEWS = [
  { isJustYours: false, label: "Whole group" },
  { isJustYours: true, label: "Just mine" },
];

/** Whose plans the board shows. */
export function ViewSwitch({
  isJustYours,
  onChange,
}: {
  isJustYours: boolean;
  onChange: (isJustYours: boolean) => void;
}) {
  return (
    <RadioGroup.Root
      aria-label="Whose plans to show"
      orientation="horizontal"
      value={String(isJustYours)}
      onValueChange={(value) => onChange(value === "true")}
      className="mb-2 flex gap-1 rounded-full bg-ink-raised p-1 sm:max-w-[420px]"
    >
      {VIEWS.map(({ isJustYours, label }) => (
        <RadioGroup.Item
          key={label}
          value={String(isJustYours)}
          className="min-h-11 flex-1 cursor-pointer rounded-full border-0 bg-transparent px-4 text-[16px] font-bold text-neutral-100 focus-visible:outline-neutral-100 data-[state=checked]:bg-neutral-100 data-[state=checked]:text-ink"
        >
          {label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
