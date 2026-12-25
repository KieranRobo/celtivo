import { describe, expect, it } from "vitest";

import { findGaps, journeysOf, missingReturns, splitDirections, travelSeparately } from "./flights";
import { displayName, maybeSamePerson } from "./people";
import { flight, leg, stay } from "./test-items";

const out = leg("LGW 2027-06-11T07:10", "AGP 2027-06-11T11:00");
const back = leg("AGP 2027-06-14T18:30", "LGW 2027-06-14T20:25");

describe("names", () => {
  it("shows airline names the way people write them", () => {
    expect(displayName("SMITH/SAM MR")).toBe("Sam Smith");
    expect(displayName("O'NEILL/MARY-JANE MRS")).toBe("Mary-Jane O'Neill");
    expect(displayName("Aoife Byrne")).toBe("Aoife Byrne");
  });

  it("matches a person across the ways bookings write them", () => {
    for (const other of ["Sam Smith", "Mr Sam James Smith", "SMITH/SAMMR", "S Smith", "Sam"]) {
      expect(maybeSamePerson("SMITH/SAM MR", other), other).toBe(true);
    }
    expect(maybeSamePerson("Zoë Núñez", "NUNEZ/ZOE MS")).toBe(true);
    for (const other of ["Sam Jones", "Tom Smith", "Samuel Smith", ""]) {
      expect(maybeSamePerson("Sam Smith", other), other).toBe(false);
    }
  });
});

describe("journeysOf", () => {
  it("joins connections and splits a return, even on the same day", () => {
    const viaMadrid = [
      leg("LGW 2027-06-11T07:00", "MAD 2027-06-11T10:30"),
      leg("MAD 2027-06-11T12:00", "AGP 2027-06-11T13:10"),
      back,
    ];
    expect(journeysOf(flight("f", [], viaMadrid)).map(({ legs }) => legs.length)).toEqual([2, 1]);
    const dayTrip = [out, leg("AGP 2027-06-11T18:00", "LGW 2027-06-11T19:50")];
    expect(journeysOf(flight("f", [], dayTrip))).toHaveLength(2);
  });
});

describe("missingReturns", () => {
  const missing = (...items: Parameters<typeof missingReturns>[0]) => missingReturns(items);

  it("names people with a way there and no way back", () => {
    expect(
      missing(flight("a", ["SMITH/SAM MR"], [out, back]), flight("b", ["DOYLE/JACK MR"], [out])),
    ).toEqual(["Jack Doyle"]);
  });

  it("finds a return booked separately, to another airport nearby, or under a shorter name", () => {
    const there = flight("a", ["SMITH/SAM MR"], [out]);
    expect(missing(there, flight("b", ["Sam Smith"], [back]))).toEqual([]);
    const toStansted = leg("SVQ 2027-06-14T18:30", "STN 2027-06-14T20:25");
    expect(missing(there, flight("b", ["Sam"], [toStansted]))).toEqual([]);
    // It names nobody, so it could be Sam's.
    expect(missing(there, flight("b", [], [back]))).toEqual([]);
  });

  it("still counts someone who only flew onwards", () => {
    const onwards = flight(
      "b",
      ["Sam Smith"],
      [leg("AGP 2027-06-12T09:00", "SVQ 2027-06-12T10:00")],
    );
    expect(missing(flight("a", ["Sam Smith"], [out]), onwards)).toEqual(["Sam Smith"]);
  });

  it("claims nothing about a flight that may itself be the way home, or is missing an airport", () => {
    expect(missing(stay("s"), flight("a", ["Jack Doyle"], [back]))).toEqual([]);
    expect(missing(flight("a", ["Sam"], [out, back]), flight("b", ["Jack"], [back]))).toEqual([]);
    expect(missing(flight("a", ["Jack"], [leg("LGW 2027-06-11", "? 2027-06-11")]))).toEqual([]);
    expect(missing(flight("a", ["Jack"], []))).toEqual([]);
  });

  it("works within one time zone", () => {
    const north = leg("LGW 2027-06-11T07:10", "EDI 2027-06-11T08:40");
    expect(missing(flight("a", ["Jack"], [north]))).toEqual(["Jack"]);
    const south = leg("EDI 2027-06-14T07:10", "LGW 2027-06-14T08:40");
    expect(missing(flight("a", ["Jack"], [north, south]))).toEqual([]);
  });
});

it("findGaps says who has no way home", () => {
  expect(findGaps([flight("a", ["DOYLE/JACK MR"], [out])])).toEqual([
    "Jack Doyle has no return flight yet",
  ]);
  const jack = [flight("a", ["DOYLE/JACK MR"], [out])];
  expect(findGaps(jack, ["Jack", "Sam"])).toEqual(["Jack has no return flight yet"]);
  expect(findGaps(jack, ["Jack"])).toEqual(["Jack Doyle has no return flight yet"]);
});

describe("travelSeparately", () => {
  const separately = (...items: Parameters<typeof missingReturns>[0]) =>
    travelSeparately(splitDirections(items, items));
  const fromDublin = leg("DUB 2027-06-11T15:55", "AGP 2027-06-11T20:15");

  it("is true when people land or leave on different flights", () => {
    expect(separately(flight("a", ["Sam"], [out]), flight("b", ["Jack"], [fromDublin]))).toBe(true);
    // Landing in the same place twice can't be one group, named or not.
    expect(separately(flight("a", [], [out]), flight("b", [], [fromDublin]))).toBe(true);
    const early = leg("AGP 2027-06-13T18:30", "LGW 2027-06-13T20:25");
    expect(separately(flight("a", ["Sam"], [out, back]), flight("b", ["Jo"], [out, early]))).toBe(
      true,
    );
  });

  it("is false when everyone is on the same ones, however they booked", () => {
    expect(separately(flight("a", ["Sam", "Jo"], [out]), flight("b", ["Sam", "Jo"], [back]))).toBe(
      false,
    );
    expect(separately(flight("a", ["Sam"], [out]), flight("b", ["Jo"], [out]))).toBe(false);
    const onwards = leg("AGP 2027-06-12T09:00", "SVQ 2027-06-12T10:00");
    expect(separately(flight("a", ["Sam"], [out]), flight("b", ["SAM/SAM MR"], [onwards]))).toBe(
      false,
    );
  });
});

describe("splitDirections", () => {
  it("lists landings by when they land and departures by when they leave", () => {
    const sam = flight("a", ["Sam"], [out, back]);
    const jack = flight("b", ["Jack"], [leg("DUB 2027-06-11T06:00", "AGP 2027-06-11T10:00")]);
    const { arriving, leaving } = splitDirections([sam, jack], [sam, jack]);
    expect(arriving.map(({ item }) => item.id)).toEqual(["b", "a"]);
    expect(leaving.map(({ item }) => item.id)).toEqual(["a"]);
  });
});
