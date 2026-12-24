"use client";

import { Button } from "@/components/ui/button";

import { useTravellers } from "./traveller-provider";

/** Says who this browser is taken to be, with a way to change it. */
export function YouLine() {
  const { you, ask } = useTravellers();
  // Holds its height, so nothing jumps once the browser has looked up who it is.
  return (
    <div className="flex min-h-9 min-w-0 items-center gap-2 text-[13px] text-neutral-700">
      {you && (
        <span className="min-w-0 truncate">
          You&apos;re <strong className="font-medium text-neutral-900">{you.name}</strong>
        </span>
      )}
      {you !== undefined && (
        <Button variant="ghost" className="min-h-9 shrink-0 text-[13px]" onClick={ask}>
          {you ? "Not you?" : "Who are you?"}
        </Button>
      )}
    </div>
  );
}
