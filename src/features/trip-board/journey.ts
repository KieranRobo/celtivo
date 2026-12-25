import { dayOf, shortDay } from "@/features/trip-items/format";
import type { SharedTripItem } from "@/features/trip-items/schema";

import type { BoardEntry } from "./board";
import { isJourney } from "./kinds";
import { duration, flightName } from "./words";

/** One end of a journey. What the booking doesn't say is null. */
export type JourneyEnd = {
  /** "14:45", as printed there. */
  time: string | null;
  /** "Thu 31 Dec", only when it's a different day from the start. */
  day: string | null;
  /** "Barcelona Airport" */
  place: string | null;
  /** Exactly where, if the booking says: "T1, stop 5". */
  stop: string | null;
  /** "Casablanca time", only when its clocks differ from the start's. */
  clock: string | null;
};

/** What the journey card shows, whatever is making the journey. */
export type JourneyShape = {
  from: JourneyEnd;
  /** Null when the booking says nothing about arriving. */
  to: JourneyEnd | null;
  /** "2 h 10 min" */
  length: string | null;
  /** "Vueling VY7605", or the coach company. */
  provider: string | null;
  /** Where to be, in the booking's own words. */
  notes: string | null;
};

/**
 * An entry as a journey, or null when it isn't one or has no time to show. Without an `endLocation`, a coach's
 * or train's `location` may name either end or both, so it's a note: we don't guess which end it means.
 */
export function journeyOf(
  entry: BoardEntry,
  airports: Record<string, string>,
): JourneyShape | null {
  const { item, leg, date, time, endDate, endTime, edge, knownStart, knownEnd } = entry;
  if (!isJourney(item) || !item.startsLocal || !time || edge) return null;
  const length = knownStart !== null && knownEnd !== null ? duration(knownEnd - knownStart) : null;
  const day = endDate && endDate !== date ? shortDay.format(dayOf(endDate)) : null;

  if (leg) {
    const nameOf = (code: string | null) => (code ? (airports[code] ?? code) : "Airport not given");
    return {
      from: { ...NOWHERE, time, place: nameOf(leg.departure.airport) },
      to: { ...NOWHERE, time: endTime, day, place: nameOf(leg.arrival.airport) },
      length,
      provider: flightName(entry),
      notes: null,
    };
  }
  const zone = item.endTimeZone?.split("/").at(-1)?.replaceAll("_", " ");
  const clock = zone ? `${zone} time` : null;
  const start = { ...NOWHERE, time };
  const end = { ...NOWHERE, time: endTime, day };
  const shared = { length, provider: item.provider };
  if (!item.endLocation) {
    const to = endDate ? { ...end, place: clock } : null;
    return { ...shared, from: start, to, notes: item.location };
  }
  return {
    ...shared,
    from: { ...start, ...placeAndStop(item.location) },
    to: {
      ...end,
      ...placeAndStop(item.endLocation),
      clock: hasOtherClocks(item, knownEnd) ? clock : null,
    },
    notes: null,
  };
}

/** Whether it arrives by other clocks than it left by. Spain and Andorra are two zones that always agree. */
function hasOtherClocks({ timeZone, endTimeZone }: SharedTripItem, end: number | null): boolean {
  if (!timeZone || !endTimeZone || end === null) return false;
  const [here, there] = [timeZone, endTimeZone].map((zone) =>
    new Date(end).toLocaleString("en-GB", { timeZone: zone }),
  );
  return here !== there;
}

const NOWHERE = { day: null, place: null, stop: null, clock: null };

/** "Barcelona Airport, T1, stop 5" is a place, then the exact stop. The words stay the booking's own. */
function placeAndStop(text: string | null) {
  const [, place, stop] = /^([^,]*[^,\s])\s*,\s*(\S[^]*)$/.exec(text ?? "") ?? [];
  return { place: place ?? text, stop: stop ?? null };
}
