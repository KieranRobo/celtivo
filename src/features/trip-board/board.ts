import { zonedTimeToInstant } from "@/features/extraction/time";
import type { FlightLeg, SharedTripItem, TripItemCategory } from "@/features/trip-items/schema";
import { addDays, localDate, tripDates, tripTimeZone } from "@/features/trip-items/dates";
import { mayShareSomeone } from "@/features/trip-items/people";

import { arrivalBefore } from "./check-in";
import { isHire, isParty } from "./kinds";

/** One thing on the board: an item, one leg of a flight, or one end of something that lasts days. */
export type BoardEntry = {
  key: string;
  item: SharedTripItem;
  leg?: FlightLeg;
  title: string;
  /** The day it's listed under, as printed: "2027-06-11". Null when nothing says. */
  date: string | null;
  /** "15:00" as printed, or null when the booking gave no time. */
  time: string | null;
  /** The end as printed, when the booking gives one that comes after the start. */
  endDate: string | null;
  endTime: string | null;
  /** In milliseconds. Without a time, the whole day. */
  start: number;
  end: number;
  /** The booking doesn't say when it ends, so `end` is a guess and must never be shown. */
  isEndGuessed: boolean;
  /**
   * The same two instants, but only where the booking gives both the time and its zone. Lengths and gaps
   * that people read come from these and nothing else.
   */
  knownStart: number | null;
  knownEnd: number | null;
  /** Set when this is only the start or the end of something that lasts days. */
  edge?: "start" | "end";
  /** A check-in that waits for the group to arrive: when it opens, as printed. It has no `time`. */
  opensAt?: string;
  /** The time between the end of the plan before it that day and the start of this one. */
  gap?: { after: string; length: number };
};

export type BoardDay = {
  date: string;
  /** The last of several days in a row with nothing booked. Otherwise the same as `date`. */
  until: string;
  /** Empty when nothing is booked. */
  entries: BoardEntry[];
  /** On days with nothing booked: what's going on all the same, like a ski pass. */
  during: string[];
};

export type Board = {
  /** The group's today, where the trip is. */
  today: string;
  /** What the board leads with: what's on now, or else what's next. Null on a free day. */
  lead: BoardEntry | null;
  isLeadOn: boolean;
  /** Set when the board leads with today itself, because the next plan is some way off. */
  freeDay: { next: BoardEntry; hadPlans: boolean } | null;
  /** What follows the lead on its day. */
  restOfDay: BoardEntry[];
  /** Also on now: the hotel, the hire car, and anything else that overlaps the lead. */
  ongoing: BoardEntry[];
  /** Every other day still to come, with days of the trip that have nothing booked run together. */
  days: BoardDay[];
  undated: BoardEntry[];
  /** In the order it happened. */
  done: BoardEntry[];
};

const HOUR = 3_600_000;
/** Longer than this runs in the background of the trip rather than being what's happening. */
const LASTS_HOURS = 12;
/** An overnight ferry or coach is still one journey. */
const JOURNEY_LASTS_HOURS = 24;
/** On a day of the trip, a plan further off than this doesn't lead the page: today does. */
const SOON_HOURS = 12;
/** How long to call something "on now" when its booking doesn't say when it ends. */
const GUESSED_HOURS: Record<TripItemCategory, number> = {
  flight: 3,
  stay: 1,
  transport: 1,
  food: 2,
  activity: 2,
  other: 1,
};
const EVENING = "18:00";
/** From here on, anything but a meal may well go on past midnight. */
const LATE_EVENING = "20:00";
const MOSTLY_OVER = "04:00";

/** `travellers` are the names of everyone going. They settle whether a journey carries the whole group. */
export function buildBoard(items: SharedTripItem[], now: number, travellers: string[] = []): Board {
  const zone = tripTimeZone(items);
  const all = items.map((item) => entriesOf(item, zone));
  const unmoved = all.flatMap(({ moments }) => moments);
  for (const entries of all) waitForArrival(entries, unmoved, travellers);
  const moments = withGaps(all.flatMap(({ moments }) => moments).sort(inOrder));
  const lasting = all.flatMap(({ lasting }) => lasting ?? []);
  const isOn = ({ start, end }: BoardEntry) => start <= now && now < end;

  // Something with no time could be at any point in its day, so it's never said to be on now.
  const on = moments.filter((entry) => entry.time && isOn(entry));
  const ahead = moments.filter((entry) => entry.date && !on.includes(entry) && now < entry.end);
  const today = localDate(new Date(now), zone);
  const trip = tripDates(items);

  const first = on.at(-1) ?? ahead.at(0) ?? null;
  const isFree =
    first !== null &&
    on.length === 0 &&
    trip !== null &&
    trip.start <= today &&
    today <= trip.end &&
    first.date! > today &&
    !(first.time && first.start - now <= SOON_HOURS * HOUR);
  const lead = isFree ? null : first;

  const rest = ahead.filter((entry) => entry !== lead);
  const booked = new Set(moments.map(({ date }) => date));
  const days: BoardDay[] = [];
  for (const entry of rest) {
    if (lead && entry.date === lead.date) continue;
    const day = days.find(({ date }) => date === entry.date);
    if (day) day.entries.push(entry);
    else days.push({ date: entry.date!, until: entry.date!, entries: [entry], during: [] });
  }
  if (trip) {
    // Today is shown already when the page leads with it, or with something soon after it.
    const isTodayShown = isFree || (lead !== null && lead.date! > today);
    const from = isTodayShown ? addDays(today, 1) : today;
    for (
      let date = from > trip.start ? from : trip.start;
      date <= trip.end;
      date = addDays(date, 1)
    ) {
      if (!booked.has(date)) {
        days.push({ date, until: date, entries: [], during: duringOf(date, lasting) });
      }
    }
  }

  return {
    today,
    lead,
    isLeadOn: on.length > 0,
    freeDay: isFree ? { next: first, hadPlans: booked.has(today) } : null,
    restOfDay: lead ? rest.filter((entry) => entry.date === lead.date) : [],
    ongoing: [
      ...on.filter((entry) => entry !== lead),
      ...lasting.filter(isOn).sort((a, b) => a.end - b.end),
    ],
    days: runTogether(days.sort((a, b) => a.date.localeCompare(b.date))),
    undated: moments.filter((entry) => !entry.date),
    done: moments.filter((entry) => entry.date && entry.end <= now),
  };
}

/** Joins days in a row with nothing booked, so that a long trip isn't a wall of blanks. */
function runTogether(days: BoardDay[]): BoardDay[] {
  const runs: BoardDay[] = [];
  for (const day of days) {
    const last = runs.at(-1);
    if (
      last &&
      last.entries.length === 0 &&
      day.entries.length === 0 &&
      addDays(last.until, 1) === day.date &&
      last.during.join() === day.during.join()
    ) {
      last.until = day.until;
    } else runs.push({ ...day });
  }
  return runs;
}

/** Hotels and hire are the background of a day, and "other" holds things like insurance. */
function duringOf(date: string, lasting: BoardEntry[]): string[] {
  return lasting
    .filter(({ item }) => !["stay", "other"].includes(item.category) && !isHire(item))
    .filter((entry) => entry.date! <= date && date <= (entry.endDate ?? entry.date!))
    .map(({ title }) => title);
}

type Entries = {
  moments: BoardEntry[];
  /** The whole of something that lasts days, whose two ends are the moments. */
  lasting?: BoardEntry;
};

function entriesOf(item: SharedTripItem, tripZone: string): Entries {
  if (item.legs.length > 0) {
    const moments = item.legs.map((leg, index) => {
      const { departure, arrival } = leg;
      return momentOf({
        key: `${item.id}-${index}`,
        item,
        leg,
        title:
          departure.airport && arrival.airport
            ? `${departure.airport} to ${arrival.airport}`
            : item.title,
        starts: point(departure.localTime, departure.timeZone, tripZone, departure.at),
        ends: point(arrival.localTime, arrival.timeZone, tripZone, arrival.at),
      });
    });
    return { moments };
  }

  const starts = point(item.startsLocal, item.timeZone, tripZone, item.startsAt);
  let ends = point(item.endsLocal, item.endTimeZone ?? item.timeZone, tripZone, null);
  // A party on the 31st that "ends" on the 1st, with no time, goes on past midnight, not all the next day.
  if (starts && ends && !ends.time && isEveningOut(item, starts) && isDayAfter(starts, ends)) {
    ends = null;
  }
  const whole = momentOf({ key: item.id, item, title: item.title, starts, ends });
  if (!starts || !ends || whole.isEndGuessed || !lasts(item, starts, ends)) {
    return { moments: [whole] };
  }

  const [startTitle, endTitle] = edgeTitles(item, ends);
  const edge = (name: "start" | "end", title: string, at: Point): BoardEntry => ({
    ...whole,
    key: `${item.id}-${name}`,
    title,
    date: at.date,
    time: at.time,
    endDate: null,
    endTime: null,
    start: at.from,
    // Checking in is over once it's time to; with no time, once the day is.
    end: at.time ? at.from : at.to,
    knownStart: at.isKnown ? at.from : null,
    knownEnd: null,
    edge: name,
  });
  return {
    moments: [edge("start", startTitle, starts), edge("end", endTitle, ends)],
    lasting: whole,
  };
}

function lasts(item: SharedTripItem, starts: Point, ends: Point): boolean {
  if (starts.date === ends.date && !(starts.time && ends.time)) return false;
  if (item.category === "stay") return true;
  const hours = (ends.to - starts.from) / HOUR;
  if (item.category === "transport" && !isHire(item)) return hours >= JOURNEY_LASTS_HOURS;
  // An all-night party belongs to the evening it began.
  const isAllNighter =
    isEveningOut(item, starts) && isDayAfter(starts, ends) && (ends.time ?? "24:00") <= "12:00";
  return !isAllNighter && hours >= LASTS_HOURS;
}

const isEveningOut = (item: SharedTripItem, { time }: Point) =>
  ["food", "activity", "other"].includes(item.category) &&
  !isHire(item) &&
  time !== null &&
  time >= EVENING;

const isDayAfter = (starts: Point, ends: Point) => ends.date === addDays(starts.date, 1);

function edgeTitles(item: SharedTripItem, ends: Point): [string, string] {
  const { category, title } = item;
  if (category === "stay") return [`Check in to ${title}`, `Check out of ${title}`];
  if (isHire(item)) return [`Pick up: ${title}`, `Return: ${title}`];
  // With no time given, the last day is a day of it like the others.
  return [title, ends.time ? `${title} ends` : title];
}

type Point = {
  date: string;
  time: string | null;
  from: number;
  to: number;
  zone: string;
  /** The booking gives the time and its zone, so the instant is certain. */
  isKnown: boolean;
};

/** A printed time as an instant, or a printed date as the whole of that day there. */
function point(
  local: string | null,
  ownZone: string | null,
  tripZone: string,
  at: string | null,
): Point | null {
  if (!local) return null;
  const zone = ownZone ?? tripZone;
  const date = local.slice(0, 10);
  const time = local.slice(11) || null;
  if (time) {
    const instant = at ? Date.parse(at) : instantOf(`${date}T${time}`, zone);
    const isKnown = at !== null || ownZone !== null;
    return { date, time, from: instant, to: instant, zone, isKnown };
  }
  return {
    date,
    time,
    from: instantOf(`${date}T00:00`, zone),
    to: instantOf(`${addDays(date, 1)}T00:00`, zone),
    zone,
    isKnown: false,
  };
}

const instantOf = (local: string, zone: string) => zonedTimeToInstant(local, zone).getTime();

function momentOf({
  starts,
  ends,
  ...entry
}: Pick<BoardEntry, "key" | "item" | "leg" | "title"> & {
  starts: Point | null;
  ends: Point | null;
}): BoardEntry {
  const unknown = { endDate: null, endTime: null, knownStart: null, knownEnd: null };
  // With only an end ("return the car by 14 June"), it belongs on that day.
  const first = starts ?? ends;
  if (!first) {
    return { ...entry, ...unknown, date: null, time: null, start: 0, end: 0, isEndGuessed: true };
  }
  const { date, time } = first;
  const base = {
    ...entry,
    ...unknown,
    date,
    time,
    start: first.from,
    knownStart: starts?.isKnown ? starts.from : null,
  };
  if (!starts) return { ...base, end: first.to, isEndGuessed: true };
  if (ends && !time && ends.to > first.to) {
    return { ...base, endDate: ends.date, endTime: ends.time, end: ends.to, isEndGuessed: false };
  }
  if (!time) return { ...base, end: first.to, isEndGuessed: true };
  if (ends?.time && ends.from > first.from) {
    const knownEnd = ends.isKnown ? ends.from : null;
    const printed = { endDate: ends.date, endTime: ends.time };
    return { ...base, ...printed, knownEnd, end: ends.from, isEndGuessed: false };
  }
  if (ends && !ends.time && ends.date > date) {
    return { ...base, endDate: ends.date, end: ends.to, isEndGuessed: false };
  }
  return { ...base, end: guessedEnd(entry.item, first), isEndGuessed: true };
}

/** Nobody leaves an evening out after two hours: a meal has until midnight, a party until 4. */
function guessedEnd(item: SharedTripItem, starts: Point): number {
  const usual = starts.from + GUESSED_HOURS[item.category] * HOUR;
  if (!isEveningOut(item, starts)) return usual;
  const isLate = isParty(item) || (item.category !== "food" && starts.time! >= LATE_EVENING);
  const nextDay = addDays(starts.date, 1);
  return Math.max(usual, instantOf(`${nextDay}T${isLate ? MOSTLY_OVER : "00:00"}`, starts.zone));
}

/** Moves a check-in to after the journey that takes the group there. The rule is in check-in.ts. */
function waitForArrival(
  { moments, lasting }: Entries,
  unmoved: BoardEntry[],
  travellers: string[],
) {
  const checkIn = moments.at(0);
  if (!lasting || checkIn?.edge !== "start" || checkIn.item.category !== "stay") return;
  const arrival = arrivalBefore(checkIn, unmoved, travellers);
  if (!arrival) return;
  const { opensAt, start, end } = arrival;
  // Nobody is staying there yet, either.
  lasting.start = start;
  moments[0] = { ...checkIn, time: null, knownStart: null, opensAt, start, end };
}

/** Notes the gap before each plan, where the plan before it that day really ends and this one really begins. */
function withGaps(moments: BoardEntry[]): BoardEntry[] {
  return moments.map((entry, index) => {
    const previous = moments[index - 1];
    if (!previous || previous.date !== entry.date) return entry;
    // Check-in opens and check-out closes: neither is a time to be somewhere.
    if (entry.edge && entry.item.category === "stay") return entry;
    if (entry.knownStart === null || previous.knownEnd === null) return entry;
    const isLastToEnd = moments
      .slice(0, index)
      .every(({ knownEnd }) => (knownEnd ?? 0) <= previous.knownEnd!);
    if (!isLastToEnd || !mayShareSomeone(previous.item.people, entry.item.people)) return entry;
    const length = entry.knownStart - previous.knownEnd;
    return length > 0 ? { ...entry, gap: { after: previous.key, length } } : entry;
  });
}

/** By time, with anything that has no time at the end of its day, when it may still be to come. */
function inOrder(a: BoardEntry, b: BoardEntry): number {
  const at = (entry: BoardEntry) => (entry.time || entry.opensAt ? entry.start : entry.end - 1);
  return at(a) - at(b);
}
