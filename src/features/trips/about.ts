import { tripDates } from "@/features/trip-items/dates";
import { dayOf, joined } from "@/features/trip-items/format";
import type { SharedTripItem } from "@/features/trip-items/schema";

import type { Trip } from "./schema";

const fullDay = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * Where and when, as the organiser said it or else as the bookings do. Worked out when the page is shown,
 * never saved. What neither says is left out: an airport or a time zone isn't where the group is going.
 */
export function aboutTrip(
  { destination, roughDates }: Pick<Trip, "destination" | "roughDates">,
  items: SharedTripItem[],
): { label: string; value: string }[] {
  const about = [];
  const stay = onlyStay(items);
  if (destination) about.push({ label: "Where to", value: destination });
  else if (stay) about.push({ label: "Staying at", value: stay });

  const dates = tripDates(items);
  if (roughDates) about.push({ label: "Rough dates", value: roughDates });
  else if (dates) {
    const days = [...new Set([dates.start, dates.end])];
    const value = days.map((date) => fullDay.format(dayOf(date))).join(" to ");
    about.push({ label: "Dates", value });
  }
  return about;
}

/** The one place they're staying, in the booking's words. With several, none of them is the place. */
function onlyStay(items: SharedTripItem[]): string | null {
  const stays = items.filter(({ category }) => category === "stay");
  const [first] = stays;
  if (!first?.location || stays.some(({ location }) => location !== first.location)) return null;
  const { title, location } = first;
  return location.includes(title) ? location : joined([title, location]);
}
