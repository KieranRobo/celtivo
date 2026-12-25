import { dayOf, shortDay } from "@/features/trip-items/format";

import type { BoardEntry } from "./board";
import { isJourney } from "./kinds";
import { duration, flightName } from "./words";

/** One end of a journey. What the booking doesn't say is null. */
export type JourneyEnd = {
  /** "14:45", as printed there. */
  time: string | null;
  /** "Thu 31 Dec", only when it's a different day from the start. */
  day: string | null;
  place: string | null;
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
 * An entry as a journey, or null when it isn't one or has no time to show. A coach or train has a single
 * `location` that may name either end or both, so it's a note: we don't guess which end it means.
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
      from: { time, day: null, place: nameOf(leg.departure.airport) },
      to: { time: endTime, day, place: nameOf(leg.arrival.airport) },
      length,
      provider: flightName(entry),
      notes: null,
    };
  }
  const zone = item.endTimeZone?.split("/").at(-1)?.replaceAll("_", " ");
  return {
    from: { time, day: null, place: null },
    to: endDate ? { time: endTime, day, place: zone ? `${zone} time` : null } : null,
    length,
    provider: item.provider,
    notes: item.location,
  };
}
