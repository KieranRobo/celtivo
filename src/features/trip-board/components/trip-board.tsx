"use client";

import { CheckIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { ItemDetails } from "@/features/trip-items/components/item-details";
import { dayOf, joined, shortDay } from "@/features/trip-items/format";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { itemKey } from "@/features/trip-live/keep-place";
import { cn } from "@/lib/utils";

import type { Person } from "@/features/trip-items/who";

import { buildBoard, type BoardEntry } from "../board";
import { useNow } from "../use-now";
import { placeOf, timeLeft, timesOf, untilOf, whoIsOn } from "../words";
import { Arrivals } from "./arrivals";
import { Bookings, Who, type View } from "./entry-parts";
import { KindDisc } from "./kind-disc";
import { OthersRow } from "./others-row";
import { FreeDay, LeadDay } from "./lead-day";
import { Missing } from "./missing";
import { Days } from "./timeline";
import { ViewSwitch } from "./view-switch";

/** What's on now and the rest of its day, then the days after. The sooner it is, the bigger it is. */
export function TripBoard({
  items,
  now: rendered,
  travellers = [],
  youId = null,
  airports = {},
  isStopped,
}: {
  /** At least one: a trip with none shows its first steps instead. */
  items: SharedTripItem[];
  /** When the server rendered this, in milliseconds. */
  now: number;
  /** Everyone going. */
  travellers?: Person[];
  /** Who's looking. Their own plans lead, and other people's are smaller. */
  youId?: string | null;
  /** Airport names by code. A code that isn't here is shown as it is. */
  airports?: Record<string, string>;
  /** Stays at that moment, for the landing page's example trips. */
  isStopped?: boolean;
}) {
  const now = useNow(rendered, isStopped);
  // It opens on the whole group each time, so nobody is left wondering where the rest went.
  const [isJustYours, setIsJustYours] = useState(false);
  const board = buildBoard(items, now, { travellers, youId, isJustYours });
  const { today, lead, freeDay, restOfDay, ongoing, days, undated, done } = board;
  const ahead = [lead, ...restOfDay, ...ongoing, ...undated, ...days.flatMap((day) => day.entries)];
  const idsOf = (entries: BoardEntry[]) =>
    entries.flatMap(({ bookings }) => bookings.map(({ id }) => id));
  const aheadIds = idsOf(ahead.filter((entry) => entry !== null));
  const overIds = new Set(idsOf(done).filter((id) => !aheadIds.includes(id)));
  const view: View = { today, now, travellers, youId, isJustYours, airports };
  const isNothingLeft = !lead && !freeDay;
  const hasDays = days.length > 0 || undated.length > 0;

  return (
    <>
      {board.hasOthers && <ViewSwitch isJustYours={isJustYours} onChange={setIsJustYours} />}
      {/* On a wide screen the days run down the right, beside both halves of the rest. Each column keeps its
own height, so opening details on one side never stretches a card on the other. */}
      <div
        className={cn(
          "grid grid-cols-[minmax(0,1fr)] items-start gap-2",
          hasDays && "lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]",
        )}
      >
        <div className="flex min-w-0 flex-col gap-2">
          {lead && <LeadDay board={board} lead={lead} view={view} />}
          {freeDay && <FreeDay freeDay={freeDay} items={items} view={view} />}
          {isNothingLeft && !board.hasOthersAhead && done.length > 0 && <AllDone />}
          {isNothingLeft && board.hasOthersAhead && undated.every(({ isOthers }) => isOthers) && (
            <YoursDone isJustYours={isJustYours} />
          )}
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
          <Missing
            items={board.items}
            overIds={overIds}
            travellers={travellers}
            youId={youId}
            isJustYours={isJustYours}
          />
        </div>
        {hasDays && (
          <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <Days days={days} undated={undated} view={view} />
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-2 empty:hidden">
          <Arrivals items={board.items} overIds={overIds} travellers={travellers} youId={youId} />
          {done.length > 0 && <Done entries={done} view={view} />}
        </div>
      </div>
    </>
  );
}

function Ongoing({ entry, view, isWide }: { entry: BoardEntry; view: View; isWide: boolean }) {
  const { today, now } = view;
  const place = placeOf(entry);
  if (entry.isOthers) {
    return (
      <li data-live={itemKey(entry.item.id)} className="sm:col-span-2">
        <OthersRow entry={entry} view={view} />
      </li>
    );
  }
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
        <Who entry={entry} view={view} />
        <Bookings entry={entry}>{place && <p className="m-0 mt-1.5">{place}</p>}</Bookings>
      </div>
    </li>
  );
}

function Done({ entries, view }: { entries: BoardEntry[]; view: View }) {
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
              placeOf(entry),
              whoIsOn(entry, view),
            ])}
            {entry.bookings.map((item) => (
              <ItemDetails key={item.id} item={item} />
            ))}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Someone who went home early, or whose bookings are all over. */
function YoursDone({ isJustYours }: { isJustYours: boolean }) {
  return (
    <section
      aria-label="Nothing else of yours"
      className="rounded-[30px] bg-trip-other px-[22px] pt-5 pb-6 text-ink lg:px-9 lg:pt-7 lg:pb-8"
    >
      <h2 className="m-0 text-[40px] leading-none font-extrabold tracking-[-0.03em] text-balance lg:text-[64px]">
        Nothing else of yours
      </h2>
      <p className="m-0 mt-4 text-[17px] leading-[1.35] font-medium">
        {isJustYours
          ? "The others still have plans. Whole group shows them."
          : "The others still have plans, below."}
      </p>
    </section>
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
