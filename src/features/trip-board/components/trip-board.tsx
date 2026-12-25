"use client";

import { CheckIcon } from "@phosphor-icons/react";

import { ItemDetails } from "@/features/trip-items/components/item-details";
import { dayOf, joined, shortDay } from "@/features/trip-items/format";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { itemKey } from "@/features/trip-live/keep-place";
import { cn } from "@/lib/utils";

import { buildBoard, type BoardEntry } from "../board";
import { useNow } from "../use-now";
import { placeOf, timeLeft, timesOf, untilOf } from "../words";
import { Arrivals } from "./arrivals";
import { CheckThis, type View } from "./entry-parts";
import { KindDisc } from "./kind-disc";
import { FreeDay, LeadDay } from "./lead-day";
import { Missing } from "./missing";
import { Days } from "./timeline";

/** What's on now and the rest of its day, then the days after. The sooner it is, the bigger it is. */
export function TripBoard({
  items,
  now: rendered,
  travellers = [],
  airports = {},
}: {
  items: SharedTripItem[];
  /** When the server rendered this, in milliseconds. */
  now: number;
  /** The names of everyone going. */
  travellers?: string[];
  /** Airport names by code. A code that isn't here is shown as it is. */
  airports?: Record<string, string>;
}) {
  const now = useNow(rendered);
  if (items.length === 0) {
    return (
      <section
        aria-label="Nothing booked yet"
        className="rounded-[30px] bg-trip-other px-6 py-8 text-ink sm:px-10 sm:py-12"
      >
        <h2 className="m-0 text-[40px] leading-none font-extrabold tracking-[-0.03em] sm:text-[72px]">
          Nothing booked yet
        </h2>
        <p className="m-0 mt-4 max-w-[52ch] text-[17px] font-medium">
          Add a screenshot, or forward a confirmation for a flight, a stay or anything else to your
          own address below. It shows up here.
        </p>
      </section>
    );
  }

  const board = buildBoard(items, now, travellers);
  const { today, lead, freeDay, restOfDay, ongoing, days, undated, done } = board;
  const ahead = [lead, ...restOfDay, ...ongoing, ...undated, ...days.flatMap((day) => day.entries)];
  const overIds = new Set(done.map(({ item }) => item.id));
  for (const entry of ahead) if (entry) overIds.delete(entry.item.id);
  const view: View = { today, now, travellers, airports };
  const hasDays = days.length > 0 || undated.length > 0;

  return (
    // On a wide screen the days run down the right, beside both halves of the rest. Each column keeps its
    // own height, so opening details on one side never stretches a card on the other.
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] items-start gap-2",
        hasDays && "lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]",
      )}
    >
      <div className="flex min-w-0 flex-col gap-2">
        {lead && <LeadDay board={board} lead={lead} view={view} />}
        {freeDay && <FreeDay freeDay={freeDay} items={items} view={view} />}
        {!lead && !freeDay && done.length > 0 && <AllDone />}
        {ongoing.length > 0 && (
          <ul
            aria-label="Also on now"
            className="m-0 grid list-none grid-cols-[minmax(0,1fr)] items-start gap-2 p-0 sm:grid-cols-2"
          >
            {ongoing.map((entry) => (
              <Ongoing key={entry.key} entry={entry} view={view} isWide={ongoing.length === 1} />
            ))}
          </ul>
        )}
        <Missing items={items} overIds={overIds} travellers={travellers} />
      </div>
      {hasDays && (
        <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Days days={days} undated={undated} view={view} />
        </div>
      )}
      <div className="flex min-w-0 flex-col gap-2 empty:hidden">
        <Arrivals items={items} overIds={overIds} travellers={travellers} />
        {done.length > 0 && <Done entries={done} travellers={travellers} />}
      </div>
    </div>
  );
}

function Ongoing({ entry, view, isWide }: { entry: BoardEntry; view: View; isWide: boolean }) {
  const { today, now, travellers } = view;
  const place = placeOf(entry, travellers);
  return (
    <li
      data-live={itemKey(entry.item.id)}
      className={cn(
        "flex items-start gap-3 rounded-3xl bg-neutral-100 px-4 py-3.5 text-ink",
        isWide && "sm:col-span-2",
      )}
    >
      <KindDisc category={entry.item.category} />
      <div className="min-w-0 flex-1 text-[15px] leading-[1.35] [overflow-wrap:anywhere]">
        <h2 className="m-0 text-[18px] leading-[1.15] font-extrabold tracking-normal">
          {entry.title}
        </h2>
        <p className="m-0">{joined([untilOf(entry, today), timeLeft(entry, today, now)])}</p>
        <CheckThis item={entry.item} />
        <ItemDetails item={entry.item}>
          {place && <p className="m-0 mt-1.5">{place}</p>}
        </ItemDetails>
      </div>
    </li>
  );
}

function Done({ entries, travellers }: { entries: BoardEntry[]; travellers: string[] }) {
  return (
    <details className="group rounded-[22px] bg-ink-raised">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-2.5 rounded-[22px] px-[18px] text-[16px] font-bold focus-visible:outline-neutral-100 [&::-webkit-details-marker]:hidden">
        <CheckIcon size={20} weight="bold" aria-hidden />
        <span className="flex-1">{entries.length} done</span>
        <span className="underline underline-offset-3 group-open:hidden">Show</span>
        <span className="hidden underline underline-offset-3 group-open:inline">Hide</span>
      </summary>
      <ul className="m-0 grid list-none items-start gap-x-12 px-[18px] pt-1 pb-4 md:grid-cols-2">
        {entries.map((entry) => (
          <li
            key={entry.key}
            data-live={itemKey(entry.item.id)}
            className="py-1.5 text-[15px] leading-[1.35] [overflow-wrap:anywhere]"
          >
            <span className="font-bold">{entry.title}</span>
            <br />
            {joined([
              shortDay.format(dayOf(entry.date!)),
              timesOf(entry),
              placeOf(entry, travellers),
            ])}
            <ItemDetails item={entry.item} />
          </li>
        ))}
      </ul>
    </details>
  );
}

function AllDone() {
  return (
    <section
      aria-label="All done"
      className="rounded-[30px] bg-trip-other px-6 py-8 text-ink sm:px-10 sm:py-12"
    >
      <h2 className="m-0 text-[48px] leading-none font-extrabold tracking-[-0.03em] sm:text-[88px]">
        That’s the trip
      </h2>
      <p className="m-0 mt-4 text-[17px] font-medium">
        Everything booked has been and gone. It’s all still below.
      </p>
    </section>
  );
}
