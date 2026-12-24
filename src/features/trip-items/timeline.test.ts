import { describe, expect, it } from "vitest";

import type { FlightLeg, SharedTripItem } from "./schema";
import { buildTimeline } from "./timeline";

const item = (id: string, changes: Partial<SharedTripItem> = {}): SharedTripItem => ({
  id,
  category: "activity",
  kind: "",
  title: id,
  summary: null,
  provider: null,
  location: null,
  startsLocal: null,
  endsLocal: null,
  timeZone: null,
  endTimeZone: null,
  startsAt: null,
  people: [],
  addedBy: null,
  details: [],
  legs: [],
  needsCheck: false,
  duplicateNote: null,
  ...changes,
});
const at = (id: string, startsLocal: string, startsAt: string | null = null) =>
  item(id, { startsLocal, startsAt });
const leg = (departs: string | null, arrives: string | null): FlightLeg => {
  const end = (localTime: string | null) => ({
    airport: null,
    localTime,
    timeZone: null,
    at: null,
  });
  return { airline: null, flightNumber: null, departure: end(departs), arrival: end(arrives) };
};
const outline = (items: SharedTripItem[]) =>
  buildTimeline(items).map(({ date, entries }) => [date, ...entries.map((entry) => entry.key)]);

describe("buildTimeline", () => {
  it("goes by date, then items with no time, then by time, with undated items last", () => {
    expect(
      outline([
        item("vague"),
        at("late", "2027-06-12T19:45"),
        at("early", "2027-06-12T09:00"),
        at("all day", "2027-06-12"),
        at("before", "2027-06-11T23:00"),
      ]),
    ).toEqual([
      ["2027-06-11", "before"],
      ["2027-06-12", "all day", "early", "late"],
      [null, "vague"],
    ]);
  });

  it("puts each leg of a flight on its own day", () => {
    const flight = item("f", {
      legs: [leg("2027-06-11T07:10", "2027-06-11T11:00"), leg(null, "2027-06-14"), leg(null, null)],
    });
    expect(outline([flight])).toEqual([
      ["2027-06-11", "f-0"],
      ["2027-06-14", "f-1"],
      [null, "f-2"],
    ]);
  });

  it("orders two time zones by instant, unless one of the day's items has none", () => {
    const madrid = at("madrid", "2027-06-12T09:30", "2027-06-12T07:30:00.000Z");
    const london = at("london", "2027-06-12T09:00", "2027-06-12T08:00:00.000Z");
    const unknown = at("unknown", "2027-06-12T09:15");
    expect(outline([london, madrid])).toEqual([["2027-06-12", "madrid", "london"]]);
    expect(outline([madrid, unknown, london])).toEqual([
      ["2027-06-12", "london", "unknown", "madrid"],
    ]);
  });
});
