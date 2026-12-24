import { describe, expect, it } from "vitest";

import { flight, item, leg, stay } from "@/features/trip-items/test-items";

import { buildBoard } from "./board";
import {
  dayHeading,
  duration,
  leadLabel,
  timeLeft,
  timesOf,
  tripDay,
  untilOf,
  untilStart,
} from "./words";

const inMadrid = (id: string, startsLocal: string | null, endsLocal: string | null = null) =>
  item(id, { startsLocal, endsLocal, timeZone: "Europe/Madrid" });

const hotel = stay("hotel", {
  title: "Hotel Sol",
  startsLocal: "2027-06-11T15:00",
  endsLocal: "2027-06-14T11:00",
});
const car = {
  ...inMadrid("car", "2027-06-11T11:45", "2027-06-14T09:00"),
  category: "transport" as const,
  kind: "car rental",
  title: "Fiat 500",
};
const sam = flight(
  "sam",
  ["Sam"],
  [
    leg("LGW 2027-06-11T07:10", "AGP 2027-06-11T11:00"),
    leg("AGP 2027-06-14T12:30", "LGW 2027-06-14T14:25"),
  ],
);
const walk = inMadrid("walk", "2027-06-12T10:00", "2027-06-12T12:00");
const lunch = inMadrid("lunch", "2027-06-12T13:30", "2027-06-12T15:00");
const kayak = inMadrid("kayak", "2027-06-12T18:30", "2027-06-12T20:30");
const dinner = { ...inMadrid("dinner", "2027-06-12T21:00"), category: "food" as const };
const paella = inMadrid("paella", "2027-06-13");
const weekend = [paella, dinner, kayak, lunch, walk, sam, car, hotel];

/** Málaga is two hours ahead of UTC in June. */
const at = (malaga: string) => Date.parse(`${malaga}:00+02:00`);
const board = (now: string, items = weekend) => buildBoard(items, at(now));
const titles = (entries: { title: string }[]) => entries.map(({ title }) => title);

describe("buildBoard", () => {
  it("leads with what's on now, and keeps the hotel and car in the background", () => {
    const { lead, isLeadOn, next, then, ongoing, later, done } = board("2027-06-12T14:20");
    expect([lead?.title, isLeadOn, next?.title, then?.title]).toEqual([
      "lunch",
      true,
      "kayak",
      "dinner",
    ]);
    expect(titles(ongoing)).toEqual(["Fiat 500", "Hotel Sol"]);
    expect(titles(done)).toEqual([
      "LGW to AGP",
      "Pick up: Fiat 500",
      "Check in to Hotel Sol",
      "walk",
    ]);
    expect(later.map(({ date, entries }) => [date, ...titles(entries)])).toEqual([
      ["2027-06-13", "paella"],
      ["2027-06-14", "Return: Fiat 500", "Check out of Hotel Sol", "AGP to LGW"],
    ]);
  });

  it("leads with what's next in free time and before the trip", () => {
    const free = board("2027-06-14T10:15");
    expect([free.lead?.title, free.isLeadOn]).toEqual(["Check out of Hotel Sol", false]);
    expect(leadLabel(free)).toBe("Free until 11:00");

    const before = board("2027-06-10T18:00");
    expect([before.lead?.title, before.next?.title]).toEqual(["LGW to AGP", "Pick up: Fiat 500"]);
    expect(leadLabel(before)).toBe("Up first");
    expect(before.ongoing).toEqual([]);
  });

  it("has nothing to lead with once everything is over", () => {
    const { lead, next, ongoing, later, done } = board("2027-06-15T09:00");
    expect([lead, next, ongoing, later]).toEqual([null, null, [], []]);
    expect(done).toHaveLength(weekend.length + 3);
  });

  it("goes by the clock at each end of a flight", () => {
    // 07:10 in London is 08:10 in Málaga.
    expect(board("2027-06-11T08:05").isLeadOn).toBe(false);
    expect(board("2027-06-11T08:15").lead?.title).toBe("LGW to AGP");
    expect(board("2027-06-14T15:20").isLeadOn).toBe(true);
    expect(board("2027-06-14T15:30").lead).toBeNull();
  });

  it("never says something with no time is on now, and keeps it until its day is over", () => {
    const items = [paella, inMadrid("breakfast", "2027-06-13T09:00", "2027-06-13T10:00")];
    expect(board("2027-06-13T08:00", items).lead?.title).toBe("breakfast");
    const evening = board("2027-06-13T19:00", items);
    expect([evening.lead?.title, evening.isLeadOn]).toEqual(["paella", false]);
    expect(leadLabel(evening)).toBe("Up next");
    expect(titles(board("2027-06-14T00:01", items).done)).toEqual(["breakfast", "paella"]);
  });

  it("guesses how long something lasts, but never says so", () => {
    const now = "2027-06-12T21:30";
    const { lead, today } = board(now);
    expect([lead?.title, lead?.isEndGuessed]).toEqual(["dinner", true]);
    expect(timeLeft(lead!, today, at(now))).toBeNull();
    expect(titles(board("2027-06-12T23:30").done)).toContain("dinner");
  });

  it("shows two things at once, leading with the one that began last", () => {
    const late = inMadrid("late", "2027-06-12T14:00", "2027-06-12T16:00");
    const { lead, ongoing } = board("2027-06-12T14:20", [lunch, late]);
    expect([lead?.title, ...titles(ongoing)]).toEqual(["late", "lunch"]);
  });

  it("handles a stay with dates but no times", () => {
    const flat = stay("flat", { startsLocal: "2027-06-11", endsLocal: "2027-06-14" });
    const { ongoing, lead, today } = board("2027-06-12T14:20", [flat]);
    expect(lead?.title).toBe("Check out of flat");
    expect(timeLeft(ongoing[0], today, at("2027-06-12T14:20"))).toBe("2 nights left");
    expect(untilOf(ongoing[0], today)).toBe("Until Mon 14 Jun");
  });

  it("copes with an end before the start, only an end, and no dates at all", () => {
    const { lead, next, undated } = board("2027-06-10T12:00", [
      inMadrid("muddled", "2027-06-12T10:00", "2027-06-11T10:00"),
      inMadrid("form", null, "2027-06-12T12:00"),
      inMadrid("vague", null),
    ]);
    expect([lead?.title, lead && timesOf(lead)]).toEqual(["muddled", "10:00"]);
    expect([next?.title, next && timesOf(next)]).toEqual(["form", "by 12:00"]);
    expect(titles(undated)).toEqual(["vague"]);
  });
});

describe("the board's words", () => {
  const MINUTE = 60_000;

  it("says how long", () => {
    expect(
      [0.2, 40, 60, 250, 24 * 60, 42 * 60, 9 * 24 * 60 + 90].map((m) => duration(m * MINUTE)),
    ).toEqual(["1 min", "40 min", "1 h", "4 h 10 min", "1 day", "1 day 18 h", "9 days"]);
  });

  it("says when and how much is left", () => {
    const now = "2027-06-12T14:20";
    const { today, lead, next, later, ongoing } = board(now);
    expect(timeLeft(lead!, today, at(now))).toBe("40 min left");
    expect(timesOf(lead!)).toBe("13:30 to 15:00");
    expect(untilStart(next!, today, at(now))).toBe("in 4 h 10 min");
    expect(untilStart(later[0].entries[0], today, at(now))).toBe("tomorrow");
    expect(ongoing.map((entry) => timeLeft(entry, today, at(now)))).toEqual([
      "1 day 18 h left",
      "2 nights left",
    ]);
    expect(later.map(({ date }) => dayHeading(date, today))).toEqual(["Tomorrow", "Monday"]);
  });

  it("counts the days of the trip, leaving out things like insurance", () => {
    const cover = { ...inMadrid("cover", "2027-01-01", "2027-12-31"), category: "other" as const };
    const day = (now: string) => tripDay([...weekend, cover], at(now));
    expect(
      ["2027-06-01T12:00", "2027-06-10T12:00", "2027-06-12T12:00", "2027-06-15T12:00"].map(day),
    ).toEqual(["Starts in 10 days", "Starts tomorrow", "Day 2 of 4", "All done"]);
    expect(tripDay([], at("2027-06-12T12:00"))).toBeNull();
  });
});
