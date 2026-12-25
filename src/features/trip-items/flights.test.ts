import { describe, expect, it } from "vitest";

import { findGaps, journeysOf, missingReturns, splitDirections, travelSeparately } from "./flights";
import { displayName, maybeSamePerson } from "./people";
import { flight, going, leg, stay, who } from "./test-items";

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
  const missing = (...items: Parameters<typeof missingReturns>[0]) =>
    missingReturns(items, going("Sam", "Jack")).map(({ name }) => name);

  it("names people with a way there and no way back", () => {
    expect(missing(flight("a", ["Sam"], [out, back]), flight("b", ["Jack"], [out]))).toEqual([
      "Jack",
    ]);
  });

  it("finds a return booked separately, to another airport nearby, or not said to be anyone's", () => {
    const there = flight("a", ["Sam"], [out]);
    expect(missing(there, flight("b", ["Sam"], [back]))).toEqual([]);
    const toStansted = leg("SVQ 2027-06-14T18:30", "STN 2027-06-14T20:25");
    expect(missing(there, flight("b", ["Sam"], [toStansted]))).toEqual([]);
    expect(missing(there, flight("b", [], [back]))).toEqual([]);
    const everyones = { ...flight("b", [], [back]), who: who("everyone") };
    expect(missing(there, everyones)).toEqual([]);
  });

  it("claims nothing about a flight that nobody has said is theirs", () => {
    expect(missing(flight("a", [], [out]))).toEqual([]);
    expect(missing({ ...flight("a", [], [out]), who: who("everyone") })).toEqual(["Sam", "Jack"]);
  });

  it("still counts someone who only flew onwards", () => {
    const onwards = flight("b", ["Sam"], [leg("AGP 2027-06-12T09:00", "SVQ 2027-06-12T10:00")]);
    expect(missing(flight("a", ["Sam"], [out]), onwards)).toEqual(["Sam"]);
  });

  it("claims nothing about a flight that may itself be the way home, or is missing an airport", () => {
    expect(missing(stay("s"), flight("a", ["Jack"], [back]))).toEqual([]);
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

it("findGaps says who has no way home, starting with you", () => {
  const items = [flight("a", ["Jack", "Sam"], [out])];
  const travellers = going("Jack", "Priya", "Sam");
  expect(findGaps(items, travellers)).toEqual([
    "Jack has no return flight yet",
    "Sam has no return flight yet",
  ]);
  expect(findGaps(items, travellers, "Sam")).toEqual([
    "You have no return flight yet",
    "Jack has no return flight yet",
  ]);
  expect(findGaps(items, going("Jack", "Sam"))).toEqual(["Nobody has a return flight yet"]);
});

describe("travelSeparately", () => {
  const separately = (...items: Parameters<typeof missingReturns>[0]) =>
    travelSeparately(splitDirections(items, items, going("Sam", "Jack", "Jo", "Priya")));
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
    expect(separately(flight("a", ["Sam"], [out]), flight("b", ["Sam"], [onwards]))).toBe(false);
  });
});

describe("splitDirections", () => {
  it("lists landings by when they land and departures by when they leave", () => {
    const sam = flight("a", ["Sam"], [out, back]);
    const jack = flight("b", ["Jack"], [leg("DUB 2027-06-11T06:00", "AGP 2027-06-11T10:00")]);
    const { arriving, leaving } = splitDirections([sam, jack], [sam, jack], going("Sam", "Jack"));
    expect(arriving.map(({ item }) => item.id)).toEqual(["b", "a"]);
    expect(leaving.map(({ item }) => item.id)).toEqual(["a"]);
  });

  it("lists a flight booked separately once, with everyone on it", () => {
    const [one, two] = [flight("a", ["Sam"], [out]), flight("b", ["Jack"], [out])];
    const { arriving } = splitDirections([one, two], [one, two], going("Sam", "Jack", "Jo"));
    expect(arriving).toHaveLength(1);
    expect([arriving[0].on, arriving[0].bookings]).toEqual([
      ["Sam", "Jack"],
      [one, two],
    ]);
    // Leaving together, but on another airline.
    const other = flight("b", ["Jack"], [{ ...out, flightNumber: "VY7001" }]);
    expect(splitDirections([one, other], [one, other], going("Sam", "Jack")).arriving).toHaveLength(
      2,
    );
  });
});
