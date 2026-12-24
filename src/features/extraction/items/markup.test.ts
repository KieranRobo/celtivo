import { describe, expect, it } from "vitest";

import { findSchemaOrgNodes } from "../schema-org";
import { flightsFromMarkup } from "./markup";

const reservation = (passenger: string, departs: string, arrives: string, to = "GVA") => ({
  "@context": "http://schema.org",
  "@type": "FlightReservation",
  reservationNumber: "XYZ789",
  underName: { "@type": "Person", name: passenger },
  reservationFor: {
    "@type": "Flight",
    flightNumber: "8231",
    airline: { "@type": "Airline", name: "easyJet", iataCode: "U2" },
    departureAirport: { "@type": "Airport", iataCode: "LGW" },
    departureTime: departs,
    arrivalAirport: { "@type": "Airport", iataCode: to },
    arrivalTime: arrives,
  },
});
const read = (...nodes: unknown[]) =>
  flightsFromMarkup(
    findSchemaOrgNodes(
      `<html><head><script type="application/ld+json">${JSON.stringify(nodes)}</script></head></html>`,
    ),
  );
const departs = "2027-02-06T07:00:00+00:00";
const arrives = "2027-02-06T09:40:00+01:00";

describe("flightsFromMarkup", () => {
  it("groups one reservation per passenger into one booking", () => {
    expect(
      read(reservation("Kieran", departs, arrives), reservation("Alex", departs, arrives)),
    ).toEqual([
      {
        provider: "easyJet",
        reference: "XYZ789",
        people: ["Kieran", "Alex"],
        segments: [
          {
            airline: "easyJet",
            flightNumber: "U28231",
            departure: {
              airport: "LGW",
              localTime: "2027-02-06T07:00",
              at: "2027-02-06T07:00:00.000Z",
            },
            arrival: {
              airport: "GVA",
              localTime: "2027-02-06T09:40",
              at: "2027-02-06T08:40:00.000Z",
            },
          },
        ],
      },
    ]);
  });

  it("leaves markup without offsets to Claude", () => {
    expect(read(reservation("Kieran", "2027-02-06T07:00:00", "2027-02-06T09:40:00"))).toEqual([]);
  });

  it("drops legs that can't be right", () => {
    expect(read(reservation("Kieran", arrives, departs))).toEqual([]);
    expect(read(reservation("Kieran", departs, arrives, "Geneva"))).toEqual([]);
  });
});
