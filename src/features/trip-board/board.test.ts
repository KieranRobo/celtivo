import { describe, expect, it } from "vitest";

import type { SharedTripItem } from "@/features/trip-items/schema";
import { flight, going, item, leg, stay, who } from "@/features/trip-items/test-items";

import type { WhoIsOn } from "@/features/trip-items/who";

import { buildBoard, type BoardDay } from "./board";
import {
  dayHeading,
  daysHeading,
  duration,
  gapBefore,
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

const byDay = (days: BoardDay[]) =>
  days.map(({ date, until, entries }) => [
    until === date ? date : `${date} to ${until}`,
    ...titles(entries),
  ]);

describe("buildBoard", () => {
  it("leads with what's on now, and keeps the hotel and car in the background", () => {
    const { lead, isLeadOn, restOfDay, ongoing, days, done } = board("2027-06-12T14:20");
    expect([lead?.title, isLeadOn, ...titles(restOfDay)]).toEqual([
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
    expect(byDay(days)).toEqual([
      ["2027-06-13", "paella"],
      ["2027-06-14", "Return: Fiat 500", "Check out of Hotel Sol", "AGP to LGW"],
    ]);
  });

  it("leads with what's next in free time and before the trip", () => {
    const free = board("2027-06-14T10:15");
    expect([free.lead?.title, free.isLeadOn]).toEqual(["Check out of Hotel Sol", false]);
    expect(leadLabel(free)).toBe("Free until 11:00");

    const before = board("2027-06-10T18:00");
    expect([before.lead?.title, before.restOfDay[0].title]).toEqual([
      "LGW to AGP",
      "Pick up: Fiat 500",
    ]);
    expect(leadLabel(before)).toBe("Up first");
    expect(before.ongoing).toEqual([]);
  });

  it("has nothing to lead with once everything is over", () => {
    const { lead, freeDay, ongoing, days, done } = board("2027-06-15T09:00");
    expect([lead, freeDay, ongoing, days]).toEqual([null, null, [], []]);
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
    const stroll = inMadrid("stroll", "2027-06-12T10:00");
    expect(titles(board("2027-06-12T12:30", [stroll]).done)).toEqual(["stroll"]);
  });

  it("shows two things at once, leading with the one that began last", () => {
    const late = inMadrid("late", "2027-06-12T14:00", "2027-06-12T16:00");
    const { lead, ongoing } = board("2027-06-12T14:20", [lunch, late]);
    expect([lead?.title, ...titles(ongoing)]).toEqual(["late", "lunch"]);
  });

  it("handles a stay with dates but no times", () => {
    const flat = stay("flat", { startsLocal: "2027-06-11", endsLocal: "2027-06-14" });
    const { ongoing, freeDay, today } = board("2027-06-12T14:20", [flat]);
    expect(freeDay?.next.title).toBe("Check out of flat");
    expect(timeLeft(ongoing[0], today, at("2027-06-12T14:20"))).toBe("2 nights left");
    expect(untilOf(ongoing[0], today)).toBe("Until Mon 14 Jun");
  });

  it("copes with an end before the start, only an end, and no dates at all", () => {
    const { lead, restOfDay, undated } = board("2027-06-10T12:00", [
      inMadrid("muddled", "2027-06-12T10:00", "2027-06-11T10:00"),
      inMadrid("form", null, "2027-06-12T12:00"),
      inMadrid("vague", null),
    ]);
    expect([lead?.title, lead && timesOf(lead)]).toEqual(["muddled", "10:00"]);
    expect([restOfDay[0].title, timesOf(restOfDay[0])]).toEqual(["form", "by 12:00"]);
    expect(titles(undated)).toEqual(["vague"]);
  });
});

describe("a ski trip", () => {
  const names = ["Maya", "Jonas", "Priya"];
  const fly = (id: string, on: WhoIsOn, from: string, to: string) => ({
    ...flight(id, [], [leg(from, to)]),
    who: who(on),
  });
  const out = fly("out", "everyone", "LGW 2026-12-30T09:20", "BCN 2026-12-30T12:35");
  const home = fly("home", "everyone", "BCN 2027-01-05T20:40", "LGW 2027-01-05T22:05");
  const coach = {
    ...inMadrid("Coach", "2026-12-30T14:10", "2026-12-30T18:40"),
    category: "transport" as const,
    kind: "airport coach",
    who: who("everyone"),
  };
  const hut = stay("hut", {
    title: "Hut",
    startsLocal: "2026-12-30T15:00",
    endsLocal: "2027-01-05T11:30",
  });
  const skis = { ...inMadrid("Skis", "2026-12-31T09:00", "2027-01-05T10:00"), kind: "ski hire" };
  const party = { ...inMadrid("Party", "2026-12-31T21:30"), kind: "party" };
  const trip: SharedTripItem[] = [home, party, skis, hut, coach, out];
  /** Spain and Andorra are an hour ahead of UTC in winter. */
  const on = (now: string, items = trip) =>
    buildBoard(items, Date.parse(`${now}:00+01:00`), { travellers: going(...names) });
  const checkIn = (items: SharedTripItem[]) =>
    on("2026-12-29T12:00", items).restOfDay.find(({ edge }) => edge === "start")!;

  it("reads as one trip beforehand, with the empty days run together", () => {
    const { lead, restOfDay, days } = on("2026-12-25T12:00");
    expect(titles([lead!, ...restOfDay])).toEqual(["LGW to BCN", "Coach", "Check in to Hut"]);
    expect(byDay(days)).toEqual([
      ["2026-12-31", "Pick up: Skis", "Party"],
      ["2027-01-01 to 2027-01-04"],
      ["2027-01-05", "Return: Skis", "Check out of Hut", "BCN to LGW"],
    ]);
    expect(daysHeading(days[1], "2026-12-25")).toBe("Fri 1 Jan to Mon 4 Jan");
  });

  it("keeps a month with little booked short, and says what lasts through a day", () => {
    const long = stay("long", { startsLocal: "2027-02-01T15:00", endsLocal: "2027-03-01T10:00" });
    const course = inMadrid("Ski course", "2027-02-10T09:00", "2027-02-12T16:00");
    const { days } = on("2027-01-01T12:00", [long, course]);
    expect(byDay(days)).toEqual([
      ["2027-02-02 to 2027-02-09"],
      ["2027-02-10", "Ski course"],
      ["2027-02-11"],
      ["2027-02-12", "Ski course ends"],
      ["2027-02-13 to 2027-02-28"],
      ["2027-03-01", "Check out of long"],
    ]);
    expect(days.map(({ during }) => during.join())).toEqual(["", "", "Ski course", "", "", ""]);
  });

  it("gives the last day of something with no times the same name as the first", () => {
    const skiing = inMadrid("Skiing", "2027-01-04", "2027-01-07");
    const { lead, days } = on("2027-01-01T12:00", [skiing]);
    expect(lead?.title).toBe("Skiing");
    expect(timesOf(lead!)).toBe("until Thu 7 Jan");
    expect(byDay(days)).toEqual([["2027-01-05 to 2027-01-06"], ["2027-01-07", "Skiing"]]);
    expect(days[0].during).toEqual(["Skiing"]);
    expect(timesOf(days[1].entries[0])).toBe("last day");
  });

  it("measures the gap between plans from instants, across time zones", () => {
    const { restOfDay } = on("2026-12-25T12:00");
    expect(gapBefore(restOfDay[0])).toBe("1 h 35 min until the coach");
    expect(restOfDay[0].gap?.after).toBe("out-0");

    const layover = flight(
      "layover",
      [],
      [
        leg("BCN 2026-12-30T08:00", "DUB 2026-12-30T09:45"),
        leg("DUB 2026-12-30T14:00", "LGW 2026-12-30T15:20"),
      ],
    );
    // On Madrid time, an hour ahead of where the flight lands.
    const next = { ...coach, startsLocal: "2026-12-30T17:20", endsLocal: "2026-12-30T18:00" };
    const gaps = on("2026-12-25T12:00", [layover, next]).restOfDay.map(gapBefore);
    expect(gaps).toEqual(["4 h 15 min until the flight", "1 h until the coach"]);
  });

  it("gives no gap it can't be sure of", () => {
    const gapAfter = (first: Partial<SharedTripItem>, second: Partial<SharedTripItem> = {}) =>
      on("2026-12-25T12:00", [
        { ...coach, id: "first", who: who([]), endsLocal: "2026-12-30T16:00", ...first },
        { ...coach, id: "second", who: who([]), startsLocal: "2026-12-30T17:00", ...second },
      ]).restOfDay[0].gap?.length;
    expect(gapAfter({})).toBe(3_600_000);
    expect(gapAfter({ endsLocal: null })).toBeUndefined();
    expect(gapAfter({ endsLocal: "2026-12-30" })).toBeUndefined();
    expect(gapAfter({ timeZone: null })).toBeUndefined();
    expect(gapAfter({ who: who(["Maya"]) }, { who: who(["Priya"]) })).toBeUndefined();
    expect(gapAfter({ endsLocal: "2026-12-30T17:30" })).toBeUndefined();
  });

  it("leads with today when nothing is booked, not with checking out in days", () => {
    const { lead, freeDay, ongoing, days } = on("2027-01-02T11:00");
    expect([lead, freeDay?.next.title, freeDay?.hadPlans]).toEqual([null, "Return: Skis", false]);
    expect(titles(ongoing)).toEqual(["Skis", "Hut"]);
    expect(byDay(days)[0]).toEqual(["2027-01-03 to 2027-01-04"]);

    const lunchOnly = [hut, inMadrid("lunch", "2027-01-02T13:00", "2027-01-02T14:00")];
    expect(on("2027-01-02T15:00", lunchOnly).freeDay?.hadPlans).toBe(true);
  });

  it("still leads with an early start the night before", () => {
    const { lead, freeDay } = on("2026-12-30T22:00");
    expect([lead?.title, freeDay]).toEqual(["Pick up: Skis", null]);
  });

  it("leaves checking in until the group has arrived", () => {
    const riding = on("2026-12-30T16:00");
    expect(riding.lead?.title).toBe("Coach");
    expect([riding.restOfDay[0].title, riding.restOfDay[0].time]).toEqual([
      "Check in to Hut",
      null,
    ]);
    expect(timesOf(riding.restOfDay[0])).toBe("after you arrive, check-in from 15:00");
    expect([titles(riding.done), riding.ongoing]).toEqual([["LGW to BCN"], []]);

    const arrived = on("2026-12-30T18:45");
    expect([arrived.lead?.title, arrived.isLeadOn]).toEqual(["Check in to Hut", false]);
    expect(titles(arrived.ongoing)).toEqual(["Hut"]);
    expect(titles(on("2026-12-30T21:00").done)).toContain("Check in to Hut");
  });

  it("moves check-in only when the whole group is known to arrive later", () => {
    expect(checkIn(trip).opensAt).toBe("15:00");
    // Nobody has said, so it could be everyone's.
    expect(checkIn([out, hut, { ...coach, who: who([]) }]).opensAt).toBe("15:00");
    // The three booked the same flight separately.
    const apart = names.map((name) => ({ ...out, id: name, who: who([name]) }));
    expect(checkIn([...apart, coach, hut]).opensAt).toBe("15:00");

    expect(checkIn([out, hut, { ...coach, who: who(["Priya"]) }]).opensAt).toBeUndefined();
    const priya = fly("p", ["Priya"], "DUB 2026-12-30T17:00", "BCN 2026-12-30T20:30");
    expect(checkIn([...trip, priya]).opensAt).toBeUndefined();
    // There by the time it opens.
    const early = { ...coach, startsLocal: "2026-12-30T13:00", endsLocal: "2026-12-30T14:30" };
    expect(checkIn([out, early, hut]).opensAt).toBeUndefined();
    // Out for the evening after an early arrival.
    const bus = { ...coach, startsLocal: "2026-12-30T18:30", endsLocal: "2026-12-30T19:00" };
    expect(checkIn([out, early, bus, hut]).opensAt).toBeUndefined();
  });

  it("moves check-in for an evening flight, or a train from one stay to the next", () => {
    const late = fly("late", "everyone", "LGW 2026-12-30T17:00", "BCN 2026-12-30T20:15");
    const flying = on("2026-12-30T16:00", [late, hut]);
    expect([flying.lead?.title, ...titles(flying.restOfDay)]).toEqual([
      "LGW to BCN",
      "Check in to Hut",
    ]);

    const train = { ...coach, startsLocal: "2026-12-30T16:00" };
    const alone = on("2026-12-30T12:00", [train, hut]);
    expect([alone.lead?.title, alone.lead?.opensAt]).toEqual(["Check in to Hut", undefined]);
    const before = stay("before", {
      startsLocal: "2026-12-28T15:00",
      endsLocal: "2026-12-30T10:00",
    });
    expect(on("2026-12-30T12:00", [before, train, hut]).restOfDay[0].opensAt).toBe("15:00");
  });

  it("keeps a party with no end going past midnight, under the day it began", () => {
    for (const now of ["2026-12-31T23:45", "2027-01-01T00:40", "2027-01-01T03:30"]) {
      const { lead, isLeadOn } = on(now);
      expect([lead?.title, isLeadOn, lead?.date]).toEqual(["Party", true, "2026-12-31"]);
    }
    expect(byDay(on("2027-01-01T00:40").days)[0]).toEqual(["2027-01-01 to 2027-01-04"]);
    expect(titles(on("2027-01-01T04:10").done)).toContain("Party");

    const meal = { ...inMadrid("Meal", "2026-12-31T19:00"), category: "food" as const };
    expect(on("2026-12-31T23:30", [meal]).isLeadOn).toBe(true);
    expect(on("2027-01-01T00:10", [meal]).isLeadOn).toBe(false);
  });

  it("keeps a party that ends the next morning in one piece", () => {
    for (const endsLocal of ["2027-01-01T03:00", "2027-01-01T10:00", "2027-01-01"]) {
      const { lead, days } = on("2026-12-31T20:00", [hut, { ...party, endsLocal }]);
      expect([lead?.title, lead?.date]).toEqual(["Party", "2026-12-31"]);
      expect(days[0].entries).toEqual([]);
    }
    const { lead } = on("2026-12-31T20:00", [{ ...party, endsLocal: "2027-01-01T03:00" }]);
    expect(timesOf(lead!)).toBe("21:30 to Fri 1 Jan, 03:00");
  });

  it("keeps an overnight ride in one piece", () => {
    const night = { ...coach, startsLocal: "2026-12-30T20:00", endsLocal: "2026-12-31T09:30" };
    expect(on("2026-12-30T12:00", [night]).lead?.title).toBe("Coach");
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
    const { today, lead, restOfDay, days, ongoing } = board(now);
    expect(timeLeft(lead!, today, at(now))).toBe("40 min left");
    expect(timesOf(lead!)).toBe("13:30 to 15:00");
    expect(untilStart(restOfDay[0], today, at(now))).toBe("in 4 h 10 min");
    expect(untilStart(days[0].entries[0], today, at(now))).toBe("tomorrow");
    expect(ongoing.map((entry) => timeLeft(entry, today, at(now)))).toEqual([
      "1 day 18 h left",
      "2 nights left",
    ]);
    expect(days.map(({ date }) => dayHeading(date, today))).toEqual(["Tomorrow", "Monday"]);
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
