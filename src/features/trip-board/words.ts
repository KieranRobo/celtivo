import { dayOf, joined, shortDay } from "@/features/trip-items/format";
import { isOn } from "@/features/trip-items/who";
import { whoLabel } from "@/features/trip-items/who-words";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { addDays, localDate, tripDates, tripTimeZone } from "@/features/trip-items/dates";

import type { Board, BoardDay, BoardEntry, Group } from "./board";
import { isHire, shortName } from "./kinds";

// What the board says about times. Printed times are shown as printed; "in 4 h" comes from instants.

const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });
const MINUTE = 60_000;
const DAY = 86_400_000;

const daysBetween = (from: string, to: string) =>
  Math.round((dayOf(to).getTime() - dayOf(from).getTime()) / DAY);

/** "40 min", "4 h 10 min", "1 day 18 h", "9 days" */
export function duration(milliseconds: number): string {
  const minutes = Math.max(1, Math.round(milliseconds / MINUTE));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  if (days >= 7 || hours % 24 === 0) return plural(days, "day");
  return `${plural(days, "day")} ${hours % 24} h`;
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** "in 4 h 10 min", or the day when the booking gave no time. */
export function untilStart(entry: BoardEntry, today: string, now: number): string {
  if (entry.opensAt) return "when you arrive";
  if (entry.time) return `in ${duration(entry.start - now)}`;
  const days = daysBetween(today, entry.date!);
  if (days <= 0) return "today";
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

/** "40 min left" or "2 nights left"; null when the booking doesn't say when it ends. */
export function timeLeft(entry: BoardEntry, today: string, now: number): string | null {
  if (entry.isEndGuessed) return null;
  const last = entry.item.endsLocal?.slice(0, 10);
  if (last && !entry.leg) {
    const nights = daysBetween(today, last);
    if (entry.item.category === "stay" && nights > 0) return `${plural(nights, "night")} left`;
    if (!entry.item.endsLocal!.slice(11)) {
      return nights > 0 ? `${plural(nights, "day")} left` : "last day";
    }
  }
  return `${duration(entry.end - now)} left`;
}

/** "Today", "Tomorrow" or "Mon 14 Jun" */
export function dayName(date: string, today: string): string {
  if (date === today) return "Today";
  return date === addDays(today, 1) ? "Tomorrow" : shortDay.format(dayOf(date));
}

/** A heading for a day: "Today", "Tomorrow" or "Monday". */
export function dayHeading(date: string, today: string): string {
  if (date === today) return "Today";
  return date === addDays(today, 1) ? "Tomorrow" : weekday.format(dayOf(date));
}

/** "Fri 1 Jan to Mon 4 Jan", for days in a row with nothing booked */
export function daysHeading({ date, until }: BoardDay, today: string): string {
  const first = dayName(date, today);
  return until === date ? first : `${first} to ${dayName(until, today)}`;
}

/** "13:30 to 15:00", with the day or place at the other end when it's a different one. */
export function timesOf(entry: BoardEntry): string {
  const { item, leg, time, edge, opensAt } = entry;
  if (opensAt) return `after you arrive, check-in from ${opensAt}`;
  if (!time && edge && item.category !== "stay" && !isHire(item) && !item.endsLocal!.slice(11)) {
    return edge === "end" ? "last day" : `until ${shortDay.format(dayOf(item.endsLocal!))}`;
  }
  if (!time) return "time not given";
  if (!item.startsLocal && !leg) return `by ${time}`;
  if (edge && item.category === "stay") return `${edge === "start" ? "from" : "by"} ${time}`;
  const end = endOf(entry);
  if (!end) return time;
  return leg ? `${time}, lands ${end}` : `${time} to ${end}`;
}

/** "15:00", "Thu 31 Dec, 02:00" or "09:00 (Casablanca time)" */
export function endOf({ item, leg, date, endDate, endTime }: BoardEntry): string | null {
  if (!endDate) return null;
  const end = [endDate !== date && shortDay.format(dayOf(endDate)), endTime]
    .filter(Boolean)
    .join(", ");
  const place = !leg && item.endTimeZone?.split("/").at(-1)?.replaceAll("_", " ");
  return place && endTime ? `${end} (${place} time)` : end;
}

/** "1 h 35 min until the coach" */
export const gapBefore = (entry: BoardEntry): string | null =>
  entry.gap ? `${duration(entry.gap.length)} until ${shortName(entry.item)}` : null;

/** "6 nights", for a check-in. */
export function nightsOf({ item, edge }: BoardEntry): string | null {
  if (edge !== "start" || item.category !== "stay" || !item.startsLocal || !item.endsLocal) {
    return null;
  }
  const nights = daysBetween(item.startsLocal, item.endsLocal);
  return nights > 0 ? plural(nights, "night") : null;
}

/** "Today, 18:30 to 20:30" */
export const whenOf = (entry: BoardEntry, today: string) =>
  entry.date ? `${dayName(entry.date, today)}, ${timesOf(entry)}` : "No date yet";

/** "Until Mon 14 Jun, 11:00" */
export function untilOf(entry: BoardEntry, today: string): string {
  const endLocal = entry.leg ? entry.leg.arrival.localTime : entry.item.endsLocal;
  if (!endLocal || entry.isEndGuessed) return whenOf(entry, today);
  const day = endLocal.slice(0, 10) !== today && dayName(endLocal.slice(0, 10), today);
  return `Until ${[day, endLocal.slice(11)].filter(Boolean).join(", ") || "the end of today"}`;
}

/** "Vueling VY7605" */
export function flightName({ item, leg }: BoardEntry): string {
  const airline = leg?.airline ?? item.provider;
  if (!leg?.flightNumber) return joined([airline, "Flight number not given"]);
  return [airline, leg.flightNumber].filter(Boolean).join(" ");
}

/** "Tarifa port", or both ends of a journey when they're known apart: "Tarifa port to Tangier Ville" */
export const whereOf = ({ location, endLocation }: SharedTripItem): string | null =>
  endLocation ? (location ? `${location} to ${endLocation}` : `To ${endLocation}`) : location;

/** Where it is. A flight has its number instead of a place. */
export const placeOf = (entry: BoardEntry): string | null =>
  entry.leg ? flightName(entry) : whereOf(entry.item);

/** "You and Gwen". Null when nobody has said, or there's only one person it could be. */
export const whoIsOn = ({ on }: Pick<BoardEntry, "on">, { travellers, youId }: Group) =>
  travellers.length > 1 ? whoLabel(on, travellers, youId) : null;

/** The names on its bookings, where they say something its people don't. */
export function namesOnBooking({ on, bookings }: BoardEntry): string | null {
  const names = bookings.flatMap(({ who }) => who.names);
  const isTold =
    on === "everyone" || (on.length > 0 && names.every(({ is }) => is && isOn(on, is)));
  return isTold ? null : [...new Set(names.map(({ name }) => name))].join(", ") || null;
}

/** Over the biggest block. */
export function leadLabel(board: Board): string {
  const { lead, isLeadOn, today } = board;
  if (isLeadOn) return "On now";
  const isFirst = [...board.done, ...board.ongoing].every(({ isOthers }) => isOthers);
  if (isFirst) return "Up first";
  return lead?.time && lead.date === today ? `Free until ${lead.time}` : "Up next";
}

/** "Day 2 of 4", or how long until the trip. Null until something has a date. */
export function tripDay(items: SharedTripItem[], now: number): string | null {
  const dates = tripDates(items);
  if (!dates) return null;
  const today = localDate(new Date(now), tripTimeZone(items));
  if (today > dates.end) return "All done";
  const ahead = daysBetween(today, dates.start);
  if (ahead > 0) return ahead === 1 ? "Starts tomorrow" : `Starts in ${ahead} days`;
  return `Day ${1 - ahead} of ${daysBetween(dates.start, dates.end) + 1}`;
}
