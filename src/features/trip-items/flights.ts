import type { FlightLeg, SharedTripItem } from "./schema";
import {
  isOn,
  isUnsaid,
  mayShareSomeone,
  sameWho,
  whoTogether,
  type Person,
  type WhoIsOn,
} from "./who";

/** Legs flown one after another, such as LHR → MAD → AGP. A return is a second journey. */
export type Journey = {
  item: SharedTripItem;
  legs: FlightLeg[];
  /** Every booking for it, `item` first: friends often book the same flight separately. */
  bookings: SharedTripItem[];
  /** Everyone on it, whichever booking they're on. */
  on: WhoIsOn;
};

const from = (journey: Journey) => journey.legs[0].departure;
const to = (journey: Journey) => journey.legs.at(-1)!.arrival;

/** A flight's legs, split where someone stays somewhere rather than changing planes. */
export function journeysOf(item: SharedTripItem): Journey[] {
  const journeys: Journey[] = [];
  for (const leg of item.legs) {
    const current = journeys.at(-1);
    if (current && isConnection(current.legs, leg)) current.legs.push(leg);
    else journeys.push({ item, legs: [leg], bookings: [item], on: item.who.on });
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

/**
 * Whether two bookings are for the same flight: the same airports, leaving at the same time. Flight numbers
 * have to agree if both are known, as two airlines can leave together.
 */
export function isSameFlight(a: FlightLeg, b: FlightLeg): boolean {
  const same = (one: string | null, two: string | null) => !one || !two || one === two;
  const number = ({ flightNumber }: FlightLeg) => flightNumber?.replace(/\s+/g, "") ?? null;
  return (
    a.departure.airport !== null &&
    a.arrival.airport !== null &&
    a.departure.airport === b.departure.airport &&
    a.arrival.airport === b.arrival.airport &&
    hasTime(a.departure.localTime) &&
    a.departure.localTime === b.departure.localTime &&
    same(a.arrival.localTime, b.arrival.localTime) &&
    same(number(a), number(b))
  );
}

const hasTime = (localTime: string | null): localTime is string => Boolean(localTime?.slice(11));

/** Everyone's flights, sorted into the way there and the way home. One booked separately is there once. */
export function splitDirections(
  flights: SharedTripItem[],
  allItems: SharedTripItem[],
  travellers: Person[],
) {
  const trip = flightsOnTrip(allItems);
  const arriving: Journey[] = [];
  const leaving: Journey[] = [];
  for (const journey of flights.flatMap(journeysOf)) {
    const direction = isWayHome(journey, trip) ? leaving : arriving;
    const same = direction.find(
      ({ legs }) =>
        legs.length === journey.legs.length &&
        legs.every((leg, index) => isSameFlight(leg, journey.legs[index])),
    );
    if (same) same.bookings.push(journey.item);
    else direction.push(journey);
  }
  for (const journey of [...arriving, ...leaving]) {
    journey.on = whoTogether(
      journey.bookings.map(({ who }) => who),
      travellers,
    );
  }
  return {
    arriving: arriving.sort((a, b) => compare(to(a), to(b))),
    leaving: leaving.sort((a, b) => compare(from(a), from(b))),
  };
}

/**
 * The travellers with a flight there and none back. Only what's known for certain: a flight with a missing
 * airport, or one that may itself be the way home, claims nothing, and one nobody has said who it's for
 * could be anyone's way home.
 */
export function missingReturns(items: SharedTripItem[], travellers: Person[]): Person[] {
  const trip = flightsOnTrip(items);
  return travellers.filter(({ id }) => {
    if (!trip.journeys.some(({ on }) => isOn(on, id))) return false;
    const theirs = journeysFor([id], trip.journeys);
    if (theirs.some((journey) => !from(journey).airport || !to(journey).airport)) return false;
    return !theirs.some((journey) => isWayHome(journey, trip));
  });
}

/** What's missing, worked out by code: left to Claude, it was mentioned in 1 plan of 10. */
export function findGaps(
  items: SharedTripItem[],
  travellers: Person[],
  youId?: string | null,
): string[] {
  const missing = missingReturns(items, travellers);
  if (missing.length > 1 && missing.length === travellers.length) {
    return ["Nobody has a return flight yet"];
  }
  return missing
    .toSorted((a, b) => Number(b.id === youId) - Number(a.id === youId))
    .map(({ id, name }) => `${id === youId ? "You have" : `${name} has`} no return flight yet`);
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
  const isSame =
    from(one).airport === from(two).airport &&
    to(one).airport === to(two).airport &&
    from(one).localTime === from(two).localTime &&
    to(one).localTime === to(two).localTime;
  if (isSame) return false;
  if (!isUnsaid(one.on) && !isUnsaid(two.on)) return !sameWho(one.on, two.on);
  // Without knowing who: a group can't take two flights at once, or land at (or leave) one place twice.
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

/** One that hasn't been said could be anyone's, so it counts for everyone. */
const journeysFor = (who: WhoIsOn, journeys: Journey[]): Journey[] =>
  journeys.filter(({ on }) => mayShareSomeone(on, who));

function isWayHome(journey: Journey, { journeys, stayZones }: TripFlights): boolean {
  const earlier = journeysFor(journey.on, journeys).filter(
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
