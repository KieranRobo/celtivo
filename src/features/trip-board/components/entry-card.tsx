import { itemKey } from "@/features/trip-live/keep-place";
import { cn } from "@/lib/utils";

import type { BoardEntry } from "../board";
import { timeLeft, untilStart } from "../words";
import { EntryBody, type View } from "./entry-parts";
import { KindDisc, KINDS } from "./kind-disc";

/** A plan in its colour. `lg` is what the board leads with, `md` what comes right after. */
export function EntryCard({
  entry,
  view,
  label,
  isOn = false,
  size,
}: {
  entry: BoardEntry;
  view: View;
  /** "Free until 18:30" */
  label: string;
  isOn?: boolean;
  size: "lg" | "md";
}) {
  const { today, now } = view;
  const left = isOn ? timeLeft(entry, today, now) : null;
  const isLead = size === "lg";
  return (
    <section
      aria-label={isLead ? (isOn ? "On now" : "Up next") : label}
      data-live={itemKey(entry.item.id)}
      className={cn(
        "rounded-[30px] px-[22px]",
        isLead ? "pt-5 pb-6 lg:px-9 lg:pt-7 lg:pb-8" : "pt-4 pb-4 lg:px-9 lg:pt-6 lg:pb-6",
        KINDS[entry.item.category].colour,
      )}
    >
      <div className="flex items-center gap-3 text-[17px] leading-tight font-bold">
        <KindDisc category={entry.item.category} isOnColour />
        <p className="m-0 min-w-0 flex-1">{label}</p>
        <p className="m-0 text-right">
          {isOn
            ? (left ?? `Started at ${entry.time}`)
            : !entry.opensAt && untilStart(entry, today, now)}
        </p>
      </div>
      {left && (
        <div aria-hidden className="mt-3 h-2.5 overflow-hidden rounded-full bg-current/20">
          <div
            className="h-full rounded-full bg-current"
            style={{ width: `${((now - entry.start) / (entry.end - entry.start)) * 100}%` }}
          />
        </div>
      )}
      <h3
        className={cn(
          "m-0 mt-3.5 leading-[1.02] font-extrabold tracking-[-0.03em] text-balance [overflow-wrap:anywhere]",
          titleSize(entry.title, isLead),
        )}
      >
        {entry.title}
      </h3>
      <EntryBody entry={entry} view={view} size={size} />
    </section>
  );
}

/** Long names, like a coach's whole route, get smaller type rather than half the screen. */
function titleSize(title: string, isLead: boolean): string {
  if (title.length > 42)
    return isLead ? "text-[25px] lg:text-[38px]" : "text-[22px] lg:text-[28px]";
  if (title.length > 20)
    return isLead ? "text-[32px] lg:text-[50px]" : "text-[26px] lg:text-[34px]";
  return isLead ? "text-[44px] lg:text-[72px]" : "text-[34px] lg:text-[46px]";
}
