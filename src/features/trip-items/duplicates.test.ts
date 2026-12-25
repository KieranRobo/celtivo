import { describe, expect, it } from "vitest";

import {
  alreadyOnTrip,
  duplicateNote,
  likelyMatches,
  readBefore,
  type Matchable,
} from "./duplicates";

const stay = (title: string, start: string | null, reference: string | null = "TRV909131") => ({
  category: "stay" as const,
  reference,
  title,
  starts: start ? [start] : [],
});
const flight = (reference: string | null, ...starts: string[]): Matchable => ({
  category: "flight",
  reference,
  title: "Flight",
  starts,
});
const matched = (incoming: Matchable[], existing: Matchable[]) => [
  ...alreadyOnTrip(incoming, existing).keys(),
];

describe("alreadyOnTrip", () => {
  const sol = stay("Hotel Sol, Málaga", "2027-06-11T15:00");
  const mar = stay("Hotel Mar", "2027-06-13");

  it("matches the same reference and category, however the reference is written", () => {
    expect(matched([{ ...sol, reference: "trv-909131" }], [sol])).toEqual([0]);
    expect(matched([{ ...sol, category: "transport" }], [sol])).toEqual([]);
    expect(matched([{ ...sol, reference: null }], [{ ...sol, reference: null }])).toEqual([]);
  });

  it("matches a reminder that leaves out the date or names it differently", () => {
    expect(matched([stay("Your stay", null)], [sol])).toEqual([0]);
    expect(matched([stay("Your stay", "2027-06-11")], [sol])).toEqual([0]);
  });

  it("tells two stays under one reference apart, whatever order they come in", () => {
    expect(matched([mar, sol], [sol, mar]).sort()).toEqual([0, 1]);
    expect(matched([mar, sol], [sol])).toEqual([1]);

    const villaA = stay("Villa Azul", "2027-06-11");
    const villaB = stay("Villa Blanca", "2027-06-11");
    expect(matched([villaB, villaA], [villaA])).toEqual([1]);
  });

  it("matches a check-in reminder for one leg, but keeps a leg the trip doesn't have", () => {
    const both = flight("K7PQ2M", "2027-06-11T07:10", "2027-06-14T18:30");
    expect(matched([flight("K7PQ2M", "2027-06-14T18:30")], [both])).toEqual([0]);
    expect(
      matched([flight("K7PQ2M", "2027-06-14T18:30")], [flight("K7PQ2M", "2027-06-11T07:10")]),
    ).toEqual([]);
  });
});

describe("likelyMatches", () => {
  const start = "2027-06-11T16:20";
  const onTrip = flight("BO8I1Q", start);

  it("treats O and 0, and I and 1, as the same in a reference", () => {
    expect(likelyMatches(flight("B0811Q", start), [onTrip])).toEqual([0]);
    expect(likelyMatches(flight("B0811Q", start), [flight("BO8L1Q", start)])).toEqual([]);
    expect(likelyMatches(flight("BO8I1Q", "2027-06-14T09:00"), [onTrip])).toEqual([]);
    // An email is matched without asking anyone, so there it must be exact.
    expect(matched([flight("B0811Q", start)], [onTrip])).toEqual([]);
  });

  it("matches the same start when a reference is missing, closest title first", () => {
    const villaA = stay("Villa Azul", "2027-06-11");
    const villaB = stay("Villa Blanca", "2027-06-11");
    expect(likelyMatches(stay("Villa Blanca", "2027-06-11", null), [villaA, villaB])).toEqual([
      1, 0,
    ]);
  });

  it("matches a similar title when a date is missing too", () => {
    const code = (title: string) => stay(title, null, null);
    expect(likelyMatches(code("Flat gate"), [code("Flat gate code"), code("Pool")])).toEqual([0]);
  });
});

describe("duplicateNote", () => {
  it("flags references that only differ by look-alikes", () => {
    const start = "2027-06-11T07:10";
    expect(duplicateNote(flight("BO8I1Q", start), flight("B0811Q", start))).toMatch(/May be/);
  });

  it("flags the same category and start when a reference is missing", () => {
    const known = stay("Hotel Sol", "2027-06-11T15:00");
    expect(duplicateNote(known, stay("Our hotel", "2027-06-11", null))).toMatch(/May be the same/);
    expect(duplicateNote(known, stay("Our hotel", "2027-06-11T16:00", null))).toBeNull();
    expect(duplicateNote(stay("A", null, null), stay("A", null, null))).toBeNull();
  });

  it("leaves two people's bookings on one flight alone", () => {
    const start = "2027-06-11T07:10";
    expect(duplicateNote(flight("K7PQ2M", start), flight("ZZ9PLM", start))).toBeNull();
  });

  it("flags one reference with two dates, which may be a change of plan", () => {
    expect(
      duplicateNote(flight("K7PQ2M", "2027-06-11T07:10"), flight("K7PQ2M", "2027-06-12T07:10")),
    ).toMatch(/different date/);
  });
});

describe("readBefore", () => {
  const hotelA = stay("Hotel Sol", "2027-06-11T15:00");
  const hotelB = stay("Casa Luna", "2027-06-14T15:00");

  it("knows an item again when its date or its name was read differently", () => {
    const laterDate = { ...hotelA, starts: ["2027-06-12T15:00"] };
    const otherName = { ...hotelA, title: "Your stay" };
    expect(readBefore([laterDate], [hotelA])).toEqual(new Map([[0, 0]]));
    expect(readBefore([otherName], [hotelA])).toEqual(new Map([[0, 0]]));
  });

  it("tells two stays under one reference apart, in any order", () => {
    expect(readBefore([hotelB, hotelA], [hotelA, hotelB])).toEqual(
      new Map([
        [0, 1],
        [1, 0],
      ]),
    );
  });

  it("doesn't take a part that was missed the first time for one that was read", () => {
    expect(readBefore([hotelB], [hotelA])).toEqual(new Map());
  });
});
