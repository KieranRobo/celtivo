import type { FlightEndpoint, FlightSegment } from "@/features/bookings/schema";

import { flightExtractor, type FlightBooking } from "../extractors/flight";
import type { SchemaOrgNode } from "../schema-org";
import type { RawFlight, RawLegEnd } from "./schema";

/**
 * Lets schema.org markup win for the flights it describes: its times and airports are exact.
 * Claude's reading supplies what markup lacks, such as time zones, baggage and any leg or
 * booking the markup leaves out.
 */
export function applyFlightMarkup(flights: RawFlight[], nodes: SchemaOrgNode[]): RawFlight[] {
  const merged = [...flights];
  for (const extracted of flightExtractor.fromSchemaOrg(nodes)) {
    const booking = extracted.booking as FlightBooking;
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

const EMPTY: RawFlight = {
  provider: null,
  reference: null,
  people: [],
  segments: [],
  details: [],
};

function withMarkup(flight: RawFlight, booking: FlightBooking): RawFlight {
  const segments = [...flight.segments];
  for (const segment of booking.segments) {
    const index = segments.findIndex((leg) => sameLeg(leg, segment));
    const known = segments[index];
    const leg = {
      airline: segment.airline ?? known?.airline ?? null,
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
    people: flight.people.length > 0 ? flight.people : booking.travellers,
    segments,
    path: "schema_org",
  };
}

function exactEnd(exact: FlightEndpoint, known?: RawLegEnd): RawLegEnd {
  return {
    airport: exact.airport,
    localTime: exact.localTime,
    timeZone: exact.timeZone ?? known?.timeZone ?? null,
    at: exact.at,
  };
}

/**
 * The same flight number and day, or the same route and departure time. Route and day alone
 * aren't enough: two people can fly it at different times.
 */
function sameLeg(leg: RawFlight["segments"][number], segment: FlightSegment): boolean {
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
