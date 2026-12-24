import { describe, expect, it } from "vitest";

import { alreadyOnTrip, duplicateNote, type Matchable } from "./duplicates";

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
  ...alreadyOnTrip(incoming, existing),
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

describe("duplicateNote", () => {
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
