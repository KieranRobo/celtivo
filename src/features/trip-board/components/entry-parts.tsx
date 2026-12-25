"use client";

import { HourglassMediumIcon } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

import {
  EditButton,
  LooksRightButton,
  useNeedsCheck,
} from "@/features/item-editing/components/edit-button";
import { sentence } from "@/features/item-editing/words";
import { ItemDetails } from "@/features/trip-items/components/item-details";
import { capitalised, joined } from "@/features/trip-items/format";
import { listed } from "@/features/trip-items/who-words";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { itemKey } from "@/features/trip-live/keep-place";
import { WhoButton, type WhoTarget } from "@/features/whos-on/components/who-button";
import { cn } from "@/lib/utils";

import type { BoardEntry, Group } from "../board";
import { journeyOf } from "../journey";
import { gapBefore, namesOnBooking, nightsOf, timesOf, whenOf, whereOf, whoIsOn } from "../words";
import { JourneyTimes, Place } from "./journey-times";

/** What every part of the board needs to know. */
export type View = Group & {
  today: string;
  now: number;
  /** Airport names by code. */
  airports: Record<string, string>;
};

const PLAIN_TIME = {
  lg: "text-[30px] leading-[1.05] font-extrabold tracking-[-0.02em] lg:text-[40px]",
  md: "text-[24px] leading-[1.1] font-extrabold tracking-[-0.02em] lg:text-[28px]",
  sm: "text-[17px] leading-[1.3] font-bold",
};

/** Under an entry's title: who runs it, when, where and who for, each on its own line. */
export function EntryBody({
  entry,
  view,
  size,
}: {
  entry: BoardEntry;
  view: View;
  size: "lg" | "md" | "sm";
}) {
  const { item, opensAt } = entry;
  const where = whereOf(item);
  const journey = journeyOf(entry, view.airports);
  const nights = nightsOf(entry);
  const provider = journey ? journey.provider : null;
  // "Fake Coaches" under "Fake Coaches to Andorra" says nothing new.
  const isNew = provider && !entry.title.toLowerCase().includes(provider.toLowerCase());
  return (
    <div className="[overflow-wrap:anywhere]">
      {isNew && (
        <p className={cn("m-0 font-medium", size === "sm" ? "text-[15px]" : "text-[17px]")}>
          {provider}
        </p>
      )}
      <div className={cn(size === "sm" ? "mt-0.5" : "mt-3")}>
        {journey ? (
          <JourneyTimes journey={journey} size={size} />
        ) : (
          <>
            <p className={cn("m-0 tabular-nums", PLAIN_TIME[size])}>
              {opensAt ? "After you arrive" : entry.date && capitalised(timesOf(entry))}
            </p>
            {(opensAt || nights) && (
              <p className="m-0 text-[15px] leading-[1.35] font-medium">
                {joined([opensAt && `Check-in from ${opensAt}`, nights])}
              </p>
            )}
            {where && <Place>{where}</Place>}
          </>
        )}
      </div>
      <Who entry={entry} view={view} />
      <Bookings entry={entry} />
    </div>
  );
}

/** Who it's for, and the names on the booking while those say something else. */
export function Who({ entry, view }: { entry: BoardEntry; view: View }) {
  const names = namesOnBooking(entry);
  return (
    <>
      {names && (
        <p className="m-0 mt-1.5 text-[15px] leading-[1.35] font-medium [overflow-wrap:anywhere]">
          On the booking: {names}
        </p>
      )}
      {view.travellers.length > 1 && (
        <WhoButton label={whoIsOn(entry, view)} target={targetOf(entry, view)} />
      )}
    </>
  );
}

/** What "Who's on this?" is about, for an entry. */
export const targetOf = (entry: BoardEntry, { today }: View): WhoTarget => ({
  title: entry.leg ? entry.title : entry.item.title,
  when: whenOf(entry, today),
  bookings: entry.bookings,
});

/** What there is to check, and the details. A flight booked separately has each booking's own. */
export function Bookings({ entry, children }: { entry: BoardEntry; children?: ReactNode }) {
  const [first, ...others] = entry.bookings;
  return (
    <>
      <CheckThis item={first} />
      <ItemDetails item={first}>{children}</ItemDetails>
      {others.map((item) => (
        <div key={item.id} data-live={itemKey(item.id)} className="mt-2">
          <p className="m-0 text-[14px] leading-[1.45] font-bold">
            Also booked separately
            {item.who.names.length > 0 && ` for ${listed(item.who.names.map(({ name }) => name))}`}
          </p>
          <CheckThis item={item} />
          <ItemDetails item={item} />
        </div>
      ))}
    </>
  );
}

/** "1 h 35 min until the coach", between two plans, if the first is the one shown above. */
export function Gap({ entry, above }: { entry: BoardEntry; above: BoardEntry | null }) {
  const gap = gapBefore(entry);
  if (!gap || entry.gap?.after !== above?.key) return null;
  return (
    <p className="m-0 flex items-center gap-2.5 py-1.5 text-[15px] leading-[1.35] font-bold">
      <span aria-hidden className="flex w-10 shrink-0 justify-center">
        <HourglassMediumIcon size={18} weight="bold" className="text-ink-line" />
      </span>
      {gap}
    </p>
  );
}

/** Says what to look at, one thing at a time: "Looks right" answers what's shown and nothing else. */
export function CheckThis({ item }: { item: SharedTripItem }) {
  if (!useNeedsCheck(item)) return null;
  return (
    <div className="relative m-0 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] leading-[1.35]">
      <span className="rounded-full border-2 border-current px-2 text-[13px] font-bold">
        Check this
      </span>
      <span className="min-w-0">{item.duplicateNote ?? item.issues.map(sentence).join(" ")}</span>
      <div className="flex basis-full flex-wrap gap-2">
        <LooksRightButton item={item} />
        <EditButton item={item} />
      </div>
    </div>
  );
}
