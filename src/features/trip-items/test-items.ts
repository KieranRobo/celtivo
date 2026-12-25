import type { FlightLeg, SharedTripItem } from "./schema";

// Made-up items for tests.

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

export const flight = (id: string, people: string[], legs: FlightLeg[]) =>
  item(id, {
    category: "flight",
    kind: "flight",
    title: "Flight",
    people,
    legs,
    startsLocal: legs[0]?.departure.localTime ?? null,
    endsLocal: legs.at(-1)?.arrival.localTime ?? null,
  });

export const stay = (id: string, changes: Partial<SharedTripItem> = {}) =>
  item(id, { category: "stay", kind: "hotel", timeZone: "Europe/Madrid", ...changes });
