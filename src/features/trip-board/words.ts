import { dayOf, joined, shortDay } from "@/features/trip-items/format";
import { displayName } from "@/features/trip-page/people";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { addDays, localDate, tripDates, tripTimeZone } from "@/features/trip-page/schedule";

import type { Board, BoardEntry } from "./board";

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

/** A heading for a day further down: "Later today", "Tomorrow" or "Monday". */
export function dayHeading(date: string, today: string): string {
  if (date === today) return "Later today";
  return date === addDays(today, 1) ? "Tomorrow" : weekday.format(dayOf(date));
}

/** "13:30 to 15:00", with the day or place at the other end when it's a different one. */
export function timesOf(entry: BoardEntry): string {
  const { item, leg, time, date, edge } = entry;
  if (!time) return "time not given";
  if (!item.startsLocal && !leg) return `by ${time}`;
  const endLocal = leg ? leg.arrival.localTime : item.endsLocal;
  if (edge || !endLocal || endLocal < (leg?.departure.localTime ?? item.startsLocal ?? ""))
    return time;

  const endDay = endLocal.slice(0, 10) !== date && shortDay.format(dayOf(endLocal));
  const endTime = endLocal.slice(11);
  if (!endDay && !endTime) return time;
  const end = [endDay, endTime].filter(Boolean).join(", ");
  if (leg) return `${time}, lands ${end}`;
  const place = item.endTimeZone?.split("/").at(-1)?.replaceAll("_", " ");
  return `${time} to ${end}${place && endTime ? ` (${place} time)` : ""}`;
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

/** Where it is and who it's for. A flight has its number and airline instead of a place. */
export function placeOf({ item, leg }: BoardEntry): string {
  const people = item.people.map(displayName).join(", ");
  if (!leg) return joined([item.location, people]);
  return joined([
    leg.flightNumber ?? "Flight number not given",
    leg.airline ?? item.provider,
    people,
  ]);
}

/** Over the biggest block. */
export function leadLabel(board: Board): string {
  const { lead, isLeadOn, today } = board;
  if (isLeadOn) return "On now";
  if (board.done.length === 0 && board.ongoing.length === 0) return "Up first";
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
