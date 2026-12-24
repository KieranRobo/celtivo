import { zonedTimeToInstant } from "@/features/extraction/time";
import { addDays, localDate, tripDates, tripTimeZone } from "@/features/trip-items/dates";
import type { SharedTripItem } from "@/features/trip-items/schema";

/** How long before the trip the page starts to change with the days. */
const DAYS_BEFORE = 7;
/** Just after midnight, so "today" on the page is the group's today. */
const REFRESH_TIME = "00:05";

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
