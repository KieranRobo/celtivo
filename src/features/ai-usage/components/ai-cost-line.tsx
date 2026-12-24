import type { AiSpend } from "../schema";

/**
 * What the trip has cost in Claude calls, shown to everyone while we test with people we know.
 * To remove it, delete this file and its one use in the trip dashboard.
 */
export function AiCostLine({ spend }: { spend: AiSpend }) {
  const { emailsRead, uploadsRead, unpricedModels } = spend;
  const isComplete = unpricedModels.length === 0;
  return (
    <p data-live="ai-cost" className="m-0 mt-10 text-xs text-neutral-600 tabular-nums">
      AI cost so far: {isComplete ? "" : "at least "}
      {formatDollars(spend.dollars)} ({counted(emailsRead, "email")} and{" "}
      {counted(uploadsRead, "upload")} read)
      {!isComplete && `. Incomplete: no known price for ${unpricedModels.join(", ")}`}
    </p>
  );
}

const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** Four decimals, since one email costs about $0.001, and more when even that would show zero. */
export function formatDollars(dollars: number): string {
  if (dollars > 0 && dollars < 0.001) {
    const digits = new Intl.NumberFormat("en-US", {
      maximumSignificantDigits: 2,
      useGrouping: false,
    });
    return `$${digits.format(dollars)}`;
  }
  return `$${dollars.toFixed(4)}`;
}
