"use client";

import { useTravellers } from "./traveller-provider";

/** Says who this browser is taken to be. Tapping it changes that. */
export function YouLine() {
  const { you, ask } = useTravellers();
  // Unknown until the browser has looked it up. Holds its height, so nothing jumps when it has.
  if (you === undefined) return <span aria-hidden className="min-h-6" />;
  return (
    <button
      type="button"
      title={you ? "Not you?" : undefined}
      onClick={ask}
      className="min-h-6 max-w-full cursor-pointer truncate border-0 bg-transparent p-0 text-left font-bold text-inherit underline underline-offset-3 focus-visible:outline-current"
    >
      {you ? `You're ${you.name}` : "Who are you?"}
    </button>
  );
}
