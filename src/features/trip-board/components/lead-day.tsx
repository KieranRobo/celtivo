import { dayOf, joined, shortDay } from "@/features/trip-items/format";
import type { SharedTripItem } from "@/features/trip-items/schema";

import type { Board, BoardEntry } from "../board";
import { dayName, leadLabel, tripDay, untilStart } from "../words";
import { EntryCard } from "./entry-card";
import { Gap, type View } from "./entry-parts";
import { DayHeading, EntryList } from "./timeline";

/** What the board leads with, and the rest of that day. */
export function LeadDay({ board, lead, view }: { board: Board; lead: BoardEntry; view: View }) {
  const { isLeadOn, restOfDay } = board;
  const [next, ...others] = restOfDay;
  return (
    <div className="flex flex-col gap-2">
      {lead.date && (
        <div className="px-3 pt-1 pb-0.5">
          <DayHeading date={lead.date} today={view.today} />
        </div>
      )}
      {/* Keyed, or one thing's open details would pass to whatever takes its place. */}
      <EntryCard
        key={lead.key}
        entry={lead}
        view={view}
        label={leadLabel(board)}
        isOn={isLeadOn}
        size="lg"
      />
      {next && (
        <div key={next.key}>
          <Gap entry={next} above={lead} />
          <EntryCard entry={next} view={view} label={isLeadOn ? "Next" : "After that"} size="md" />
        </div>
      )}
      {others.length > 0 && (
        <div className="rounded-[30px] bg-ink-raised px-[18px] pt-1.5 pb-2 lg:px-7">
          <EntryList entries={others} above={next} view={view} />
        </div>
      )}
    </div>
  );
}

/** Today leads when nothing on it is left, rather than something days away. */
export function FreeDay({
  freeDay: { next, hadPlans },
  items,
  view: { today, now },
}: {
  freeDay: NonNullable<Board["freeDay"]>;
  items: SharedTripItem[];
  view: View;
}) {
  return (
    <section
      aria-label="Today"
      className="rounded-[30px] bg-trip-other px-[22px] pt-5 pb-6 text-ink lg:px-9 lg:pt-7 lg:pb-8"
    >
      <div className="flex items-baseline justify-between gap-3 text-[17px] leading-tight font-bold">
        <p className="m-0">
          Today, <time dateTime={today}>{shortDay.format(dayOf(today))}</time>
        </p>
        <p className="m-0 text-right">{tripDay(items, now)}</p>
      </div>
      <h2 className="m-0 mt-4 text-[40px] leading-none font-extrabold tracking-[-0.03em] text-balance lg:text-[64px]">
        {hadPlans ? "Nothing else today" : "Nothing booked today"}
      </h2>
      <p className="m-0 mt-4 text-[17px] leading-[1.35] font-medium [overflow-wrap:anywhere]">
        <span className="font-bold">Next up:</span> {next.title},{" "}
        {joined([
          [dayName(next.date!, today).replace("Tomorrow", "tomorrow"), next.time]
            .filter(Boolean)
            .join(", "),
          next.date !== null && next.time !== null && untilStart(next, today, now),
        ])}
      </p>
    </section>
  );
}
