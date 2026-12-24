import { zonedTimeToInstant } from "@/features/extraction/time";
import type { FlightLeg, SharedTripItem, TripItemCategory } from "@/features/trip-items/schema";
import { addDays, localDate, tripTimeZone } from "@/features/trip-page/schedule";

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
  /** In milliseconds. Without a time, the whole day. */
  start: number;
  end: number;
  /** The booking doesn't say when it ends, so `end` is a guess and must never be shown. */
  isEndGuessed: boolean;
  /** Set when this is only the start or the end of something that lasts days. */
  edge?: "start" | "end";
};

export type Board = {
  /** The group's today, where the trip is. */
  today: string;
  /** What the board leads with: what's on now, or else what's next. */
  lead: BoardEntry | null;
  isLeadOn: boolean;
  /** The two after the lead. */
  next: BoardEntry | null;
  then: BoardEntry | null;
  /** Also on now: the hotel, the hire car, and anything else that overlaps the lead. */
  ongoing: BoardEntry[];
  /** Everything after `then`, by day. */
  later: { date: string; entries: BoardEntry[] }[];
  undated: BoardEntry[];
  /** In the order it happened. */
  done: BoardEntry[];
};

const HOUR = 3_600_000;
/** Longer than this runs in the background of the trip rather than being what's happening. */
const LASTS_HOURS = 12;
/** How long to call something "on now" when its booking doesn't say when it ends. */
const GUESSED_HOURS: Record<TripItemCategory, number> = {
  flight: 3,
  stay: 1,
  transport: 1,
  food: 2,
  activity: 2,
  other: 1,
};

export function buildBoard(items: SharedTripItem[], now: number): Board {
  const zone = tripTimeZone(items);
  const all = items.map((item) => entriesOf(item, zone));
  const moments = all.flatMap(({ moments }) => moments).sort(inOrder);
  const isOn = ({ start, end }: BoardEntry) => start <= now && now < end;

  // Something with no time could be at any point in its day, so it's never said to be on now.
  const on = moments.filter((entry) => entry.time && isOn(entry));
  const lead = on.at(-1) ?? null;
  const ahead = moments.filter((entry) => entry.date && !on.includes(entry) && now < entry.end);
  const first = lead ?? ahead.shift() ?? null;
  const next = ahead.shift() ?? null;
  const then = ahead.shift() ?? null;

  const later: Board["later"] = [];
  for (const entry of ahead) {
    const day = later.find(({ date }) => date === entry.date);
    if (day) day.entries.push(entry);
    else later.push({ date: entry.date!, entries: [entry] });
  }

  return {
    today: localDate(new Date(now), zone),
    lead: first,
    isLeadOn: lead !== null,
    next,
    then,
    ongoing: [
      ...on.filter((entry) => entry !== lead),
      ...all
        .flatMap(({ lasting }) => lasting ?? [])
        .filter(isOn)
        .sort((a, b) => a.end - b.end),
    ],
    later: later.sort((a, b) => a.date.localeCompare(b.date)),
    undated: moments.filter((entry) => !entry.date),
    done: moments.filter((entry) => entry.date && entry.end <= now),
  };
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
        starts: point(departure.localTime, departure.timeZone ?? tripZone, departure.at),
        ends: point(arrival.localTime, arrival.timeZone ?? tripZone, arrival.at),
      });
    });
    return { moments };
  }

  const zone = item.timeZone ?? tripZone;
  const starts = point(item.startsLocal, zone, item.startsAt);
  const ends = point(item.endsLocal, item.endTimeZone ?? zone, null);
  const whole = momentOf({ key: item.id, item, title: item.title, starts, ends });
  if (!starts || !ends || whole.isEndGuessed || !lasts(item, starts, ends)) {
    return { moments: [whole] };
  }

  const [startTitle, endTitle] = edgeTitles(item);
  const edge = (name: "start" | "end", title: string, at: Point): BoardEntry => ({
    ...whole,
    key: `${item.id}-${name}`,
    title,
    date: at.date,
    time: at.time,
    start: at.from,
    // Checking in is over once it's time to; with no time, once the day is.
    end: at.time ? at.from : at.to,
    edge: name,
  });
  return {
    moments: [edge("start", startTitle, starts), edge("end", endTitle, ends)],
    lasting: whole,
  };
}

function lasts(item: SharedTripItem, starts: Point, ends: Point): boolean {
  if (starts.date === ends.date && !(starts.time && ends.time)) return false;
  return item.category === "stay" || ends.to - starts.from >= LASTS_HOURS * HOUR;
}

function edgeTitles({ category, kind, title }: SharedTripItem): [string, string] {
  if (category === "stay") return [`Check in to ${title}`, `Check out of ${title}`];
  if (
    category === "transport" &&
    /\b(rental|hire|car|van|campervan|bikes?|scooters?)\b/i.test(kind)
  )
    return [`Pick up: ${title}`, `Return: ${title}`];
  return [title, `${title} ends`];
}

type Point = { date: string; time: string | null; from: number; to: number };

/** A printed time as an instant, or a printed date as the whole of that day there. */
function point(local: string | null, zone: string, at: string | null): Point | null {
  if (!local) return null;
  const date = local.slice(0, 10);
  const time = local.slice(11) || null;
  if (time) {
    const instant = at ? Date.parse(at) : instantOf(`${date}T${time}`, zone);
    return { date, time, from: instant, to: instant };
  }
  return {
    date,
    time,
    from: instantOf(`${date}T00:00`, zone),
    to: instantOf(`${addDays(date, 1)}T00:00`, zone),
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
  // With only an end ("return the car by 14 June"), it belongs on that day.
  const first = starts ?? ends;
  if (!first) return { ...entry, date: null, time: null, start: 0, end: 0, isEndGuessed: true };
  const { date, time } = first;
  const base = { ...entry, date, time, start: first.from };
  if (!starts) return { ...base, end: first.to, isEndGuessed: true };
  if (!time) {
    const isRange = ends !== null && ends.to > first.to;
    return { ...base, end: isRange ? ends.to : first.to, isEndGuessed: !isRange };
  }
  if (ends?.time && ends.from > first.from) return { ...base, end: ends.from, isEndGuessed: false };
  if (ends && !ends.time && ends.date > date) return { ...base, end: ends.to, isEndGuessed: false };
  const guess = first.from + GUESSED_HOURS[entry.item.category] * HOUR;
  return { ...base, end: guess, isEndGuessed: true };
}

/** By time, with anything that has no time at the end of its day, when it may still be to come. */
function inOrder(a: BoardEntry, b: BoardEntry): number {
  const at = (entry: BoardEntry) => (entry.time ? entry.start : entry.end - 1);
  return at(a) - at(b);
}
