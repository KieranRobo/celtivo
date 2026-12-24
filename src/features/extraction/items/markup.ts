import { child, hasType, text, type SchemaOrgNode } from "../schema-org";
import { splitOffsetTime } from "../time";
import type { RawFlight, RawLegEnd } from "./schema";

/** A flight booking read from schema.org markup, whose times carry the exact instant. */
export type MarkupFlight = {
  provider?: string;
  reference?: string;
  people: string[];
  segments: MarkupLeg[];
};
type MarkupLeg = {
  airline?: string;
  flightNumber: string;
  departure: MarkupEnd;
  arrival: MarkupEnd;
};
type MarkupEnd = { airport: string; localTime: string; at: string };

/**
 * Lets schema.org markup win for the flights it describes: its times and airports are exact.
 * Claude's reading supplies what markup lacks, such as time zones, baggage and any leg or
 * booking the markup leaves out.
 */
export function applyFlightMarkup(flights: RawFlight[], nodes: SchemaOrgNode[]): RawFlight[] {
  const merged = [...flights];
  for (const booking of flightsFromMarkup(nodes)) {
    const index = merged.findIndex(
      (flight) =>
        (booking.reference && booking.reference === squash(flight.reference)) ||
        booking.segments.some((segment) => flight.segments.some((leg) => sameLeg(leg, segment))),
    );
    if (index === -1) merged.push(withMarkup(EMPTY, booking));
    else merged[index] = withMarkup(merged[index], booking);
  }
  return merged;
}

/** The flight bookings in the markup, one per reference; [] when any time lacks an offset. */
export function flightsFromMarkup(nodes: SchemaOrgNode[]): MarkupFlight[] {
  const byReference = new Map<string, SchemaOrgNode[]>();
  for (const node of nodes.filter((node) => hasType(node, "FlightReservation"))) {
    const reference = text(node, "reservationNumber") ?? "";
    byReference.set(reference, [...(byReference.get(reference) ?? []), node]);
  }

  const bookings: MarkupFlight[] = [];
  for (const [reference, reservations] of byReference) {
    const legs = reservations.flatMap((reservation) => markupLeg(reservation) ?? []);
    // Without explicit offsets the times are ambiguous: leave the email to Claude alone.
    if (legs.length < reservations.length) return [];
    const segments = usableLegs(legs);
    if (segments.length === 0) continue;
    const names = reservations.map((reservation) => text(child(reservation, "underName"), "name"));
    bookings.push({
      provider:
        text(child(reservations[0], "provider"), "name") ??
        text(child(child(reservations[0], "reservationFor"), "airline"), "name"),
      reference: squash(reference) || undefined,
      people: [...new Set(names.filter((name) => name !== undefined))],
      segments,
    });
  }
  return bookings;
}

function markupLeg(reservation: SchemaOrgNode): MarkupLeg | null {
  const flight = child(reservation, "reservationFor");
  const airline = child(flight, "airline");
  const departure = markupEnd(flight, "departure");
  const arrival = markupEnd(flight, "arrival");
  const number = text(flight, "flightNumber");
  if (!departure || !arrival || !number) return null;
  // flightNumber is often just the digits, with the carrier in airline.iataCode.
  const carrier = text(airline, "iataCode") ?? "";
  return {
    airline: text(airline, "name"),
    flightNumber: squash(/^\d/.test(number) ? `${carrier}${number}` : number)!,
    departure,
    arrival,
  };
}

function markupEnd(
  flight: SchemaOrgNode | undefined,
  side: "departure" | "arrival",
): MarkupEnd | null {
  const airport = squash(text(child(flight, `${side}Airport`), "iataCode") ?? null);
  const time = splitOffsetTime(text(flight, `${side}Time`) ?? "");
  if (!airport || !time) return null;
  return { airport, localTime: time.localTime, at: time.at.toISOString() };
}

/** Drops legs that can't be right and those repeated per passenger; the rest in travel order. */
function usableLegs(legs: MarkupLeg[]): MarkupLeg[] {
  const seen = new Set<string>();
  return legs
    .filter(({ flightNumber, departure, arrival }) => {
      const key = `${flightNumber}|${departure.at}`;
      const isNew = !seen.has(key);
      seen.add(key);
      return (
        isNew &&
        /^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/.test(flightNumber) &&
        /^[A-Z]{3}$/.test(departure.airport) &&
        /^[A-Z]{3}$/.test(arrival.airport) &&
        arrival.at > departure.at
      );
    })
    .sort((a, b) => a.departure.at.localeCompare(b.departure.at));
}

const EMPTY: RawFlight = {
  provider: "",
  reference: null,
  people: [],
  segments: [],
  details: [],
  price: "",
};

function withMarkup(flight: RawFlight, booking: MarkupFlight): RawFlight {
  const segments = [...flight.segments];
  for (const segment of booking.segments) {
    const index = segments.findIndex((leg) => sameLeg(leg, segment));
    const known = segments[index];
    const leg = {
      airline: segment.airline ?? known?.airline ?? "",
      flightNumber: segment.flightNumber,
      departure: exactEnd(segment.departure, known?.departure),
      arrival: exactEnd(segment.arrival, known?.arrival),
    };
    if (known) segments[index] = leg;
    else segments.push(leg);
  }
  return {
    ...flight,
    provider: booking.provider ?? flight.provider,
    reference: booking.reference ?? flight.reference,
    people: flight.people.length > 0 ? flight.people : booking.people,
    segments,
    path: "schema_org",
  };
}

/** Markup gives an offset, not a zone, so the zone is Claude's when it read the same leg. */
function exactEnd(exact: MarkupEnd, known?: RawLegEnd): RawLegEnd {
  return { ...exact, timeZone: known?.timeZone ?? null };
}

/**
 * The same flight number and day, or the same route and departure time. Route and day alone
 * aren't enough: two people can fly it at different times.
 */
function sameLeg(leg: RawFlight["segments"][number], segment: MarkupLeg): boolean {
  const { departure, arrival } = segment;
  const flightNumber = squash(leg.flightNumber);
  const sameDay = leg.departure.localTime?.slice(0, 10) === departure.localTime.slice(0, 10);
  const sameRoute =
    squash(leg.departure.airport) === departure.airport &&
    squash(leg.arrival.airport) === arrival.airport;
  return (
    sameDay &&
    (flightNumber === segment.flightNumber ||
      (sameRoute && (!flightNumber || leg.departure.localTime === departure.localTime)))
  );
}

function squash(value: string | null): string | undefined {
  return value?.replace(/\s+/g, "").toUpperCase();
}
