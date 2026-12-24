import { zonedTimeToInstant } from "@/features/extraction/time";
import type { SharedTripItem } from "@/features/trip-items/schema";

/** How long before the trip the page starts to change with the days. */
const DAYS_BEFORE = 7;
/** Just after midnight, so "today" on the page is the group's today. */
const REFRESH_TIME = "00:05";

/** Where the group will be: the zone of a stay, else of anything else on the trip. */
export function tripTimeZone(items: SharedTripItem[]): string {
  const stay = items.find((item) => item.category === "stay" && item.timeZone);
  const landing = items.flatMap((item) => item.legs)[0]?.arrival.timeZone;
  return (
    stay?.timeZone ?? landing ?? items.find((item) => item.timeZone)?.timeZone ?? "Europe/London"
  );
}

/** "2027-06-11": the date in a time zone. */
export function localDate(at: Date, timeZone: string): string {
  // The Swedish format is ISO 8601.
  return new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short" }).format(at);
}

/**
 * When to rebuild the page though nothing has changed: once a day from a week before the trip until
 * it ends. Null when the dates aren't known or the trip is over.
 */
export function nextRefresh(items: SharedTripItem[], now: Date): Date | null {
  const dates = tripDates(items);
  if (!dates) return null;
  const timeZone = tripTimeZone(items);
  const tomorrow = addDays(localDate(now, timeZone), 1);
  const firstDay = addDays(dates.start, -DAYS_BEFORE);
  const day = tomorrow > firstDay ? tomorrow : firstDay;
  return day > dates.end ? null : zonedTimeToInstant(`${day}T${REFRESH_TIME}`, timeZone);
}

/** From a week before the trip until it ends: the days the page is rebuilt on. */
export function isNearTrip(items: SharedTripItem[], now: Date): boolean {
  const dates = tripDates(items);
  const today = localDate(now, tripTimeZone(items));
  return dates !== null && today >= addDays(dates.start, -DAYS_BEFORE) && today <= dates.end;
}

export function tripDates(items: SharedTripItem[]): { start: string; end: string } | null {
  // "Other" holds things like a year's travel insurance, which would stretch the trip.
  const travel = items.filter((item) => item.category !== "other");
  const dates = (travel.some(isDated) ? travel : items).flatMap(datesOf).sort();
  return dates.length > 0 ? { start: dates[0], end: dates.at(-1)! } : null;
}

const isDated = (item: SharedTripItem) => datesOf(item).length > 0;

function datesOf(item: SharedTripItem): string[] {
  return [
    item.startsLocal,
    item.endsLocal,
    ...item.legs.flatMap((leg) => [leg.departure.localTime, leg.arrival.localTime]),
  ].flatMap((local) => (local ? local.slice(0, 10) : []));
}

export function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}
