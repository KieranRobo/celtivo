import type { FlightLeg, SharedTripItem } from "./schema";
import type { ItemWho, Person, WhoIsOn } from "./who";

// Made-up items for tests.

/** People whose names are their ids. */
export const going = (...names: string[]): Person[] => names.map((name) => ({ id: name, name }));

/** Who a plan is for, by those ids. Nobody means it hasn't been said. */
export const who = (on: WhoIsOn, changes: Partial<ItemWho> = {}): ItemWho => ({
  on,
  isChosen: false,
  names: [],
  version: 0,
  ...changes,
});

export const item = (id: string, changes: Partial<SharedTripItem> = {}): SharedTripItem => ({
  id,
  category: "activity",
  kind: "activity",
  title: id,
  summary: null,
  provider: null,
  location: null,
  endLocation: null,
  startsLocal: null,
  endsLocal: null,
  timeZone: null,
  endTimeZone: null,
  startsAt: null,
  people: [],
  who: who([]),
  addedBy: null,
  details: [],
  legs: [],
  needsCheck: false,
  duplicateNote: null,
  version: 0,
  duplicate: null,
  issues: [],
  mustFix: false,
  ...changes,
});

const ZONES: Record<string, string> = {
  LGW: "Europe/London",
  STN: "Europe/London",
  EDI: "Europe/London",
  DUB: "Europe/Dublin",
  AGP: "Europe/Madrid",
  MAD: "Europe/Madrid",
  SVQ: "Europe/Madrid",
  BCN: "Europe/Madrid",
};

/** `leg("LGW 2027-06-11T07:10", "AGP 2027-06-11T11:00")` */
export function leg(departs: string, arrives: string, flightNumber = "U28601"): FlightLeg {
  const end = (text: string) => {
    const [airport, localTime] = text.split(" ");
    return {
      airport: airport === "?" ? null : airport,
      localTime: localTime ?? null,
      timeZone: ZONES[airport] ?? null,
      at: null,
    };
  };
  return { airline: null, flightNumber, departure: end(departs), arrival: end(arrives) };
}

/** For those people, by id. */
export const flight = (id: string, people: string[], legs: FlightLeg[]) =>
  item(id, {
    category: "flight",
    kind: "flight",
    title: "Flight",
    people,
    who: who(people),
    legs,
    startsLocal: legs[0]?.departure.localTime ?? null,
    endsLocal: legs.at(-1)?.arrival.localTime ?? null,
  });

export const stay = (id: string, changes: Partial<SharedTripItem> = {}) =>
  item(id, { category: "stay", kind: "hotel", timeZone: "Europe/Madrid", ...changes });
