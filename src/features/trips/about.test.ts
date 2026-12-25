import { describe, expect, it } from "vitest";

import { flight, leg, stay } from "@/features/trip-items/test-items";

import { aboutTrip } from "./about";

const sam = flight("sam", ["Sam"], [leg("LGW 2026-12-30T09:20", "BCN 2026-12-30T12:35")]);
const hut = stay("hut", {
  title: "Hotel Inventat",
  location: "Carrer Inventat 4, Andorra",
  startsLocal: "2026-12-30T15:00",
  endsLocal: "2027-01-05T11:30",
});

describe("aboutTrip", () => {
  it("takes the organiser's word first", () => {
    const trip = { destination: "Andorra", roughDates: "New Year" };
    expect(aboutTrip(trip, [sam, hut])).toEqual([
      { label: "Where to", value: "Andorra" },
      { label: "Rough dates", value: "New Year" },
    ]);
  });

  it("fills in from the bookings", () => {
    expect(aboutTrip({}, [sam, hut])).toEqual([
      { label: "Staying at", value: "Hotel Inventat · Carrer Inventat 4, Andorra" },
      { label: "Dates", value: "30 Dec 2026 to 5 Jan 2027" },
    ]);
  });

  it("leaves out a place that isn't clear, rather than naming the airport", () => {
    const second = stay("second", { location: "Calle Inventada 12, Málaga" });
    for (const items of [[sam], [sam, hut, second], [sam, { ...hut, location: null }]]) {
      expect(aboutTrip({}, items).map(({ label }) => label)).toEqual(["Dates"]);
    }
    expect(aboutTrip({}, [])).toEqual([]);
  });
});
