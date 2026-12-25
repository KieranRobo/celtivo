import { displayName, mayShareSomeone, maybeSamePerson, whoFor } from "./people";
import type { FlightLeg, SharedTripItem } from "./schema";

/** Legs flown one after another, such as LHR → MAD → AGP. A return is a second journey. */
export type Journey = { item: SharedTripItem; legs: FlightLeg[] };

const from = (journey: Journey) => journey.legs[0].departure;
const to = (journey: Journey) => journey.legs.at(-1)!.arrival;

/** A flight's legs, split where someone stays somewhere rather than changing planes. */
export function journeysOf(item: SharedTripItem): Journey[] {
  const journeys: Journey[] = [];
  for (const leg of item.legs) {
    const current = journeys.at(-1);
    if (current && isConnection(current.legs, leg)) current.legs.push(leg);
    else journeys.push({ item, legs: [leg] });
  }
  return journeys;
}

function isConnection(soFar: FlightLeg[], next: FlightLeg): boolean {
  const landed = soFar.at(-1)!.arrival;
  const { departure, arrival } = next;
  if (!landed.airport || landed.airport !== departure.airport) return false;
  // Heading back to somewhere already passed through is a return, even on the same day.
  if (soFar.some((leg) => leg.departure.airport === arrival.airport)) return false;
  // Both clocks are the same airport's, so they can be compared as printed.
  if (!hasTime(landed.localTime) || !hasTime(departure.localTime)) return false;
  const hours = (Date.parse(`${departure.localTime}Z`) - Date.parse(`${landed.localTime}Z`)) / 36e5;
  return hours >= 0 && hours < 24;
}

const hasTime = (localTime: string | null): localTime is string => Boolean(localTime?.slice(11));

/** Everyone's flights, sorted into the way there and the way home. */
export function splitDirections(flights: SharedTripItem[], allItems: SharedTripItem[]) {
  const trip = flightsOnTrip(allItems);
  const arriving: Journey[] = [];
  const leaving: Journey[] = [];
  for (const journey of flights.flatMap(journeysOf)) {
    (isWayHome(journey, trip) ? leaving : arriving).push(journey);
  }
  return {
    arriving: arriving.sort((a, b) => compare(to(a), to(b))),
    leaving: leaving.sort((a, b) => compare(from(a), from(b))),
  };
}

/**
 * People with a flight there and none back, by display name. Only what the bookings show for
 * certain: a flight with a missing airport, or one that may itself be the way home, claims nothing.
 */
export function missingReturns(items: SharedTripItem[]): string[] {
  const trip = flightsOnTrip(items);
  const people: string[] = [];
  for (const name of trip.journeys.flatMap(({ item }) => item.people)) {
    const known = people.findIndex((other) => maybeSamePerson(name, other));
    if (known === -1) people.push(name);
    // "Sam" and later "Sam Smith": keep the fuller name.
    else if (displayName(name).length > displayName(people[known]).length) people[known] = name;
  }

  return people
    .filter((name) => {
      const theirs = journeysFor([name], trip.journeys);
      if (theirs.some((journey) => !from(journey).airport || !to(journey).airport)) return false;
      return !theirs.some((journey) => isWayHome(journey, trip));
    })
    .map(displayName);
}

/** What's missing, worked out by code: left to Claude, it was mentioned in 1 plan of 10. */
export function findGaps(items: SharedTripItem[], travellers: string[] = []): string[] {
  return missingReturns(items).map(
    // For a group of one, `whoFor` has no need to say who.
    (name) => `${whoFor([name], travellers) ?? name} has no return flight yet`,
  );
}

/**
 * Whether people come or go on different flights. If they're all on the same ones, or one group is
 * taking several flights in turn, the timeline already says it all.
 */
export function travelSeparately({ arriving, leaving }: ReturnType<typeof splitDirections>) {
  return [arriving, leaving].some((journeys) =>
    journeys.some((one, index) => journeys.slice(index + 1).some((two) => areApart(one, two))),
  );
}

function areApart(one: Journey, two: Journey): boolean {
  const isSameFlight =
    from(one).airport === from(two).airport &&
    to(one).airport === to(two).airport &&
    from(one).localTime === from(two).localTime &&
    to(one).localTime === to(two).localTime;
  if (isSameFlight) return false;
  const [people, others] = [one.item.people, two.item.people];
  if (people.length > 0 && others.length > 0) {
    const hasAll = (group: string[], names: string[]) =>
      names.every((name) => mayShareSomeone([name], group));
    return !hasAll(people, others) || !hasAll(others, people);
  }
  // With nobody named: a group can't take two flights at once, or land at (or leave) one place twice.
  if (to(one).airport === to(two).airport || from(one).airport === from(two).airport) return true;
  const [first, second] = compare(from(one), from(two)) <= 0 ? [one, two] : [two, one];
  return compare(from(second), to(first)) < 0;
}

type TripFlights = { journeys: Journey[]; stayZones: Set<string> };

function flightsOnTrip(items: SharedTripItem[]): TripFlights {
  return {
    journeys: items.flatMap(journeysOf).sort((a, b) => compare(from(a), from(b))),
    stayZones: new Set(
      items.flatMap((item) => (item.category === "stay" && item.timeZone ? item.timeZone : [])),
    ),
  };
}

/** A booking that names nobody could be anyone's, so it counts for everyone. */
function journeysFor(people: string[], journeys: Journey[]): Journey[] {
  return journeys.filter(
    ({ item }) =>
      item.people.length === 0 ||
      people.length === 0 ||
      item.people.some((name) => people.some((other) => maybeSamePerson(name, other))),
  );
}

function isWayHome(journey: Journey, { journeys, stayZones }: TripFlights): boolean {
  const earlier = journeysFor(journey.item.people, journeys).filter(
    (other) => !sameJourney(other, journey) && compare(from(other), from(journey)) < 0,
  );
  if (earlier.length > 0) {
    return earlier.some((other) => returnsTo(from(other), to(other), to(journey)));
  }

  // Their first flight can still be the way home, if they got there by train: it leaves from where
  // the group is staying, or from where others landed before it.
  const [start, end] = [from(journey), to(journey)];
  const isStay = ({ timeZone }: End) => timeZone !== null && stayZones.has(timeZone);
  if (!start.airport || !end.airport || (isStay(end) && !isStay(start))) return false;
  if (isStay(start) && end.timeZone !== null && !isStay(end)) return true;
  return journeys.some(
    (other) =>
      to(other).airport === start.airport &&
      from(other).airport !== start.airport &&
      compare(from(other), start) < 0,
  );
}

type End = FlightLeg["departure"];

/** Home again: the same airport, or another in the same time zone, like out of LGW and into STN. */
function returnsTo(home: End, away: End, end: End): boolean {
  if (!home.airport || !end.airport) return false;
  if (end.airport === home.airport) return true;
  return end.timeZone !== null && end.timeZone === home.timeZone && end.airport !== away.airport;
}

const sameJourney = (a: Journey, b: Journey) => a.item.id === b.item.id && a.legs[0] === b.legs[0];

/** By instant where both have one, else as printed. Unknown times go last. */
function compare(a: End, b: End): number {
  if (a.at && b.at) return a.at.localeCompare(b.at);
  return (a.localTime ?? "9999").localeCompare(b.localTime ?? "9999");
}
