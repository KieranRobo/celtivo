import type { FlightLeg, SharedTripItem } from "./schema";

/** One line of the timeline: an item, or one leg of a flight. */
export type TimelineEntry = {
  key: string;
  item: SharedTripItem;
  leg?: FlightLeg;
  /** "15:00", or null when the email gave no time. */
  time: string | null;
  at: string | null;
};

/** `date` is "2027-06-11", or null for everything with no date. */
export type TimelineDay = { date: string | null; entries: TimelineEntry[] };

/**
 * The trip in date order, by the dates as printed. A flight appears once per leg, so the way
 * home is on the right day. Within a day, items with no time come first; anything with no date
 * at all goes last.
 */
export function buildTimeline(items: SharedTripItem[]): TimelineDay[] {
  const days = new Map<string | null, TimelineEntry[]>();
  const add = (start: string | null, end: string | null, entry: Omit<TimelineEntry, "time">) => {
    // With only an end ("return the car by 14 June"), it belongs on that day.
    const date = (start ?? end)?.slice(0, 10) ?? null;
    const time = start?.slice(11) || null;
    days.set(date, [...(days.get(date) ?? []), { ...entry, time }]);
  };

  for (const item of items) {
    if (item.legs.length === 0) {
      add(item.startsLocal, item.endsLocal, { key: item.id, item, at: item.startsAt });
    }
    for (const [index, leg] of item.legs.entries()) {
      const { departure, arrival } = leg;
      const key = `${item.id}-${index}`;
      add(departure.localTime, arrival.localTime, { key, item, leg, at: departure.at });
    }
  }

  return [...days]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b)))
    .map(([date, entries]) => ({ date, entries: inOrder(entries) }));
}

function inOrder(entries: TimelineEntry[]): TimelineEntry[] {
  const timed = entries.filter((entry) => entry.time !== null);
  // Instants put two time zones in the right order, but only if every item that day has one.
  const byInstant = timed.every((entry) => entry.at !== null);
  const key = (entry: TimelineEntry) => (byInstant ? entry.at! : entry.time!);
  return [
    ...entries.filter((entry) => entry.time === null),
    ...timed.sort((a, b) => key(a).localeCompare(key(b))),
  ];
}
