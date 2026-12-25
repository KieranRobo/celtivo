import { addDays } from "@/features/trip-items/dates";
import { dayOf, shortDate, shortDay } from "@/features/trip-items/format";
import { itemKey } from "@/features/trip-live/keep-place";

import type { BoardDay, BoardEntry } from "../board";
import { dayHeading, daysHeading } from "../words";
import { EntryBody, Gap, type View } from "./entry-parts";
import { KindDisc } from "./kind-disc";

/** The days still to come, in order. Days with nothing booked take a line between them. */
export function Days({
  days,
  undated,
  view,
}: {
  days: BoardDay[];
  undated: BoardEntry[];
  view: View;
}) {
  return (
    <div className="flex flex-col gap-6 rounded-[30px] bg-ink-raised px-[18px] py-5 sm:px-7 lg:py-7">
      {days.map((day) =>
        day.entries.length > 0 ? (
          <section key={day.date} aria-labelledby={`day-${day.date}`}>
            <DayHeading id={`day-${day.date}`} date={day.date} today={view.today} />
            <EntryList entries={day.entries} view={view} />
          </section>
        ) : (
          <p
            key={day.date}
            className="m-0 rounded-2xl border-2 border-dashed border-ink-line px-4 py-2.5 text-[15px] leading-[1.4]"
          >
            <span className="font-bold">{daysHeading(day, view.today)}</span>{" "}
            {day.during.length > 0 ? day.during.join(", ") : "Nothing booked"}
          </p>
        ),
      )}
      {undated.length > 0 && (
        <section aria-label="No date yet">
          <h2 className={HEADING}>No date yet</h2>
          <EntryList entries={undated} view={view} />
        </section>
      )}
    </div>
  );
}

const HEADING = "m-0 text-[26px] leading-tight font-extrabold tracking-[-0.02em]";

/** "Wednesday 30 Dec" or "Tomorrow, Wed 30 Dec" */
export function DayHeading({ id, date, today }: { id?: string; date: string; today: string }) {
  const isNear = date === today || date === addDays(today, 1);
  return (
    <h2 id={id} className={HEADING}>
      {dayHeading(date, today)}{" "}
      <time dateTime={date} className="ml-0.5 text-[16px] font-medium tracking-normal">
        {isNear ? shortDay.format(dayOf(date)) : shortDate(date)}
      </time>
    </h2>
  );
}

/** A day's plans down a line, with the gaps between them. */
export function EntryList({
  entries,
  view,
  above = null,
}: {
  entries: BoardEntry[];
  view: View;
  /** What's shown right before the first one. */
  above?: BoardEntry | null;
}) {
  return (
    <ol className="m-0 mt-2 list-none p-0">
      {entries.map((entry, index) => (
        <li key={entry.key} data-live={itemKey(entry.item.id)}>
          <Gap entry={entry} above={index > 0 ? entries[index - 1] : above} />
          <div className="flex gap-3">
            <div className="flex flex-col items-center pt-1.5">
              <KindDisc category={entry.item.category} />
              {index < entries.length - 1 && (
                <span aria-hidden className="mt-1.5 w-0.5 flex-1 rounded-full bg-ink-line/50" />
              )}
            </div>
            <div className="min-w-0 flex-1 pt-1.5 pb-3">
              <h3 className="m-0 text-[19px] leading-[1.2] font-extrabold tracking-[-0.01em] [overflow-wrap:anywhere]">
                {entry.title}
              </h3>
              <EntryBody entry={entry} view={view} size="sm" />
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
