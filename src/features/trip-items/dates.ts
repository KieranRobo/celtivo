import type { SharedTripItem } from "./schema";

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
