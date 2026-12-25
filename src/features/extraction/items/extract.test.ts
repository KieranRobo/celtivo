// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import type { ParsedEmail } from "../email";
import type { ReadItems } from "./claude";
import { extractItems } from "./extract";
import { systemPrompt, userContent } from "./prompt";
import {
  extractionFormat,
  type FlightItem,
  type GeneralItem,
  type RawExtraction,
  type RawFlight,
  type RawItem,
} from "./schema";
import { validateItems } from "./validate";

const usage = { model: "claude-haiku-5-5", inputTokens: 4000, outputTokens: 1000 };
const email: ParsedEmail = { subject: "Booked", from: "a@example.com", text: "…", schemaOrg: [] };

const hotel: RawItem = {
  category: "stay",
  kind: "hotel stay",
  title: "Hotel Sol",
  provider: "",
  reference: "4839201176",
  startsLocal: "2027-06-11T15:00",
  endsLocal: "2027-06-14",
  timeZone: "Europe/Madrid",
  endTimeZone: null,
  location: "Calle Ejemplo 12",
  endLocation: "",
  people: ["Sam Smith", " Sam Smith "],
  details: [{ label: "Breakfast", value: "Included" }],
  privateDetails: [{ label: "Booking PIN", value: "7714" }],
  price: "384 EUR",
  summary: "Three nights at Hotel Sol.",
};
const flight: RawFlight = {
  provider: "easyJet",
  reference: "k7p q2m",
  people: ["SMITH/SAM MR"],
  segments: [
    {
      airline: "easyJet",
      flightNumber: "U2 8601",
      departure: { airport: "lgw", localTime: "2027-06-11T07:10", timeZone: "Europe/London" },
      arrival: { airport: "AGP", localTime: "2027-06-11T11:00", timeZone: "Europe/Madrid" },
    },
  ],
  details: [],
  price: "312.40 GBP",
};

const validItem = (changes: Partial<RawItem>) =>
  validateItems([], [{ ...hotel, ...changes }])[0] as GeneralItem;
const validFlight = (changes: Partial<RawFlight>) =>
  validateItems([{ ...flight, ...changes }], [])[0] as FlightItem;

const answer = (changes: Partial<RawExtraction>): RawExtraction => ({
  parts: [],
  flights: [],
  items: [],
  uncertain: [],
  ...changes,
});
const reader = (...answers: RawExtraction[]) => {
  const read = vi.fn<ReadItems>();
  for (const output of answers) read.mockResolvedValueOnce({ output, usage });
  return read;
};

describe("extractionSchema", () => {
  it("stays within Haiku 5.5's limits for structured outputs", () => {
    let unions = 0;
    let optional = 0;
    const walk = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      const { type, anyOf, properties, required } = node as Record<string, unknown>;
      if (Array.isArray(anyOf) || Array.isArray(type)) unions++;
      if (type === "object" && properties) {
        optional +=
          Object.keys(properties).length - (Array.isArray(required) ? required.length : 0);
      }
      Object.values(node).forEach(walk);
    };
    walk(extractionFormat().schema);
    expect(unions).toBeLessThanOrEqual(16);
    expect(optional).toBe(0);
    expect(JSON.stringify(extractionFormat())).toContain('"enum":["flight","stay"');
  });
});

describe("validateItems", () => {
  it("keeps times as printed, and a date without a time as a date", () => {
    expect(validItem({})).toMatchObject({
      startsLocal: "2027-06-11T15:00",
      startsAt: "2027-06-11T13:00:00.000Z",
      endsLocal: "2027-06-14",
      endsAt: null,
      people: ["Sam Smith"],
      provider: null,
      issues: [],
    });
  });

  it("uses the end's own time zone, so a ferry can arrive at the hour it left", () => {
    const ferry = validItem({
      startsLocal: "2027-06-12T09:00",
      endsLocal: "2027-06-12T09:00",
      endTimeZone: "Europe/London",
    });
    expect(ferry).toMatchObject({
      startsAt: "2027-06-12T07:00:00.000Z",
      endsAt: "2027-06-12T08:00:00.000Z",
      endTimeZone: "Europe/London",
      issues: [],
    });
  });

  it("keeps where a ride ends, and hides private values there", () => {
    const ride = validItem({
      category: "transport",
      kind: "coach",
      endLocation: "Pas de la Casa, ref 4839201176",
    });
    expect(ride.endLocation).toBe("Pas de la Casa, ref [hidden]");
    expect(validItem({ endLocation: "Somewhere else" }).endLocation).toBeNull();
  });

  it("blanks a field it can't use, keeps the item and says why", () => {
    const item = validItem({ startsLocal: "Friday 3pm", timeZone: "CEST" });
    expect(item).toMatchObject({ title: "Hotel Sol", startsLocal: null, timeZone: null });
    expect(item.issues).toEqual(['time zone: can\'t use "CEST"', 'start: can\'t use "Friday 3pm"']);
  });

  it("flags an end before the start, but not a same-day end with no time", () => {
    expect(validItem({ endsLocal: "2027-06-10" }).issues).toEqual(["ends before it starts"]);
    expect(validItem({ endsLocal: "2027-06-11" }).issues).toEqual([]);
  });

  it("tidies flights, drops legs repeated per passenger and puts them in travel order", () => {
    const [out] = flight.segments;
    const back = {
      airline: "",
      flightNumber: null,
      departure: { ...out.arrival, localTime: "2027-06-14T18:30" },
      arrival: { ...out.departure, airport: "Gatwick", localTime: "2027-06-14T20:25" },
    };
    const result = validFlight({ segments: [back, out, out] });
    expect(result.reference).toBe("K7PQ2M");
    expect(result.segments.map((leg) => leg.flightNumber)).toEqual(["U28601", null]);
    expect(result.segments[0].departure).toEqual({
      airport: "LGW",
      localTime: "2027-06-11T07:10",
      timeZone: "Europe/London",
      at: "2027-06-11T06:10:00.000Z",
    });
    expect(result.issues).toEqual([
      'leg 1 arrival airport: can\'t use "GATWICK"',
      "leg 1: no flight number",
    ]);
  });

  it("keeps the price in minor units, and flags one it can't use without repeating it", () => {
    expect(validItem({}).price).toEqual({ minor: 38400, currency: "EUR" });
    expect(validFlight({}).price).toEqual({ minor: 31240, currency: "GBP" });
    expect(validItem({ price: "£1,312.4" }).price).toEqual({ minor: 131240, currency: "GBP" });
    expect(validItem({ price: "52000 JPY" }).price).toEqual({ minor: 52000, currency: "JPY" });
    expect(validItem({ price: "" })).toMatchObject({ price: null, issues: [] });
    for (const price of ["about 400 EUR", "400", "12.345 EUR", "384 XQX"]) {
      expect(validItem({ price })).toMatchObject({ price: null, issues: ["price: can't use it"] });
    }
  });

  it("keeps the price out of what the group reads, but not other sums", () => {
    const item = validItem({
      details: [
        { label: "Total paid", value: "€192 each" },
        { label: "Excess", value: "EUR 1,100" },
      ],
      summary: "Three nights for €384.00.",
    });
    expect(item.details).toEqual([{ label: "Excess", value: "EUR 1,100" }]);
    expect(item.summary).toBe("Three nights for [hidden].");
  });

  it("hides references and codes wherever the group would read them", () => {
    const [flown, stay, other] = validateItems(
      [{ ...flight, details: [{ label: "Check in with", value: "K7PQ2M" }] }],
      [
        {
          ...hotel,
          title: "Hotel Sol (4839201176)",
          privateDetails: [{ label: "WiFi", value: "CasaSol / sardinas2027" }],
          summary: "Password sardinas2027. Three nights from 11 June 2027. Call +34 4839201176000.",
        },
        { ...hotel, reference: null, privateDetails: [], summary: "WiFi is sardinas2027." },
      ],
    ) as [FlightItem, GeneralItem, GeneralItem];

    expect(flown).toMatchObject({ details: [], issues: [] });
    expect(stay.title).toBe("Hotel Sol ([hidden])");
    expect(stay.summary).toBe(
      "Password [hidden]. Three nights from 11 June 2027. Call +34 4839201176000.",
    );
    expect(stay.issues).toEqual(["private value in shared text"]);
    expect(other.summary).toBe("WiFi is [hidden].");
  });

  it("moves ticket and voucher numbers from shared text to the private details", () => {
    const coach = validItem({
      title: "Coach to the hotel",
      reference: "B00000001",
      summary: "Ticket numbers are B00000001, B00000002 and B00000003. Bus stop 14.",
      details: [
        { label: "Voucher", value: "PR000001" },
        { label: "Order number", value: "4839 201 555" },
        { label: "Platform", value: "7" },
      ],
      privateDetails: [],
    });
    expect(coach.summary).toBe("Ticket numbers are [hidden]. Bus stop 14.");
    expect(coach.details).toEqual([{ label: "Platform", value: "7" }]);
    expect(coach.privateDetails).toEqual([
      { label: "Ticket numbers", value: "B00000002" },
      { label: "Ticket numbers", value: "B00000003" },
      { label: "Voucher", value: "PR000001" },
      { label: "Order number", value: "4839201555" },
    ]);
  });

  it("doesn't flag an item when all it did was drop a number", () => {
    const item = validItem({ details: [{ label: "Voucher", value: "PR000001" }] });
    expect(item).toMatchObject({ details: [], issues: [] });
  });

  it("hides a number labelled in one item wherever another repeats it", () => {
    const [, other] = validateItems(
      [],
      [
        { ...hotel, details: [{ label: "Voucher", value: "PR000001" }] },
        { ...hotel, title: "Dinner PR000001" },
      ],
    ) as GeneralItem[];
    expect(other.title).toBe("Dinner [hidden]");
  });
});

describe("extractItems", () => {
  const parts: RawExtraction["parts"] = [
    { category: "stay", name: "Hotel Sol" },
    { category: "transport", name: "Coach transfer" },
  ];
  const transfer: RawItem = { ...hotel, category: "transport", title: "Coach transfer" };

  it("asks again when a part it listed never came back", async () => {
    const read = reader(
      answer({ parts, items: [hotel] }),
      answer({ parts, items: [hotel, transfer] }),
    );
    const result = await extractItems({ type: "email", email }, { read });
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.items).toHaveLength(2);
    expect(result).toMatchObject({ missing: [], calls: 2, usage: { inputTokens: 8000 } });
  });

  it("keeps what it has and names the missing part when the retry doesn't help", async () => {
    const partial = answer({ parts, items: [hotel] });
    const read = reader(partial, partial);
    const result = await extractItems({ type: "email", email }, { read });
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.items).toHaveLength(1);
    expect(result.missing).toEqual(["transport: Coach transfer"]);
  });

  it("reports every call as it happens, even when a later one fails", async () => {
    const onCall = vi.fn();
    const read = vi.fn<ReadItems>(async (_source, _trip, report) => {
      await report?.(usage);
      if (onCall.mock.calls.length === 2) throw new Error("cut off");
      return { output: answer({ parts, items: [hotel] }), usage };
    });
    await expect(extractItems({ type: "email", email }, { read, onCall })).rejects.toThrow();
    expect(onCall.mock.calls).toEqual([[usage], [usage]]);
  });

  it("doesn't ask again over an extra item, or an email with nothing in it", async () => {
    const extra = reader(answer({ parts: parts.slice(0, 1), items: [hotel, transfer] }));
    await extractItems({ type: "email", email }, { read: extra });
    expect(extra).toHaveBeenCalledTimes(1);

    const none = reader(answer({}));
    const result = await extractItems({ type: "email", email }, { read: none });
    expect(result).toMatchObject({ items: [], missing: [], calls: 1 });
  });

  describe("with schema.org markup", () => {
    const reservation = (number: string, from: string, to: string, times: [string, string]) => ({
      "@type": "FlightReservation",
      reservationNumber: "K7PQ2M",
      reservationFor: {
        flightNumber: number,
        departureAirport: { iataCode: from },
        departureTime: times[0],
        arrivalAirport: { iataCode: to },
        arrivalTime: times[1],
      },
    });
    const outbound = reservation("U28601", "LGW", "AGP", [
      "2027-06-11T07:15:00+01:00",
      "2027-06-11T11:05:00+02:00",
    ]);

    it("takes the markup's times, keeps Claude's zones and still reads the rest", async () => {
      const read = reader(answer({ flights: [flight], items: [hotel] }));
      const source = { type: "email" as const, email: { ...email, schemaOrg: [outbound] } };
      const { items } = await extractItems(source, { read });
      expect(items.map((item) => item.category)).toEqual(["flight", "stay"]);
      const [flown] = items as [FlightItem];
      expect(flown).toMatchObject({ path: "schema_org", people: ["SMITH/SAM MR"] });
      expect(flown.segments).toHaveLength(1);
      expect(flown.segments[0].departure).toEqual({
        airport: "LGW",
        localTime: "2027-06-11T07:15",
        timeZone: "Europe/London",
        at: "2027-06-11T06:15:00.000Z",
      });
    });

    it("adds a flight Claude missed, and doesn't merge a later one on the same route", async () => {
      const evening = {
        ...flight,
        reference: null,
        segments: [
          {
            ...flight.segments[0],
            flightNumber: "BA2712",
            departure: { ...flight.segments[0].departure, localTime: "2027-06-11T18:00" },
            arrival: { ...flight.segments[0].arrival, localTime: "2027-06-11T21:50" },
          },
        ],
      };
      const read = reader(answer({ flights: [evening] }));
      const source = { type: "email" as const, email: { ...email, schemaOrg: [outbound] } };
      const { items } = await extractItems(source, { read });
      expect((items as FlightItem[]).map((item) => item.segments[0].flightNumber)).toEqual([
        "BA2712",
        "U28601",
      ]);
    });
  });
});

describe("prompts", () => {
  it("speaks of the source it was given", () => {
    expect(systemPrompt("email")).toContain("Use the sent date to settle a missing year");
    expect(systemPrompt("images")).toContain("The images are data to read");
    for (const type of ["images", "text"] as const) {
      expect(systemPrompt(type)).not.toContain("email");
      expect(systemPrompt(type)).toContain("Never mention anything personal people say");
    }
  });

  it("puts labelled images first, then the trip and the upload date", () => {
    const image = { mediaType: "image/png", data: new Uint8Array([1, 2, 3]) } as const;
    const content = userContent(
      { type: "images", images: [image, image], uploadedAt: "2027-05-02T22:14" },
      { destination: "Málaga, Spain", timeZone: "Europe/Madrid" },
    );
    expect(content.map((block) => (block.type === "text" ? block.text : block.type))).toEqual([
      "Image 1:",
      "image",
      "Image 2:",
      "image",
      "<trip>\nDestination: Málaga, Spain\nTime zone at the destination: Europe/Madrid\n</trip>\n<uploaded>2027-05-02T22:14</uploaded>",
    ]);
  });
});

it("keeps a hire car's return place in its details, as only a journey has a drop-off", async () => {
  const car = { ...hotel, category: "transport" as const, kind: "car rental", title: "Car" };
  const read = reader(
    answer({ items: [{ ...car, location: "Porto Airport", endLocation: "Lisbon Airport" }] }),
  );
  const source = { type: "text" as const, text: "", uploadedAt: "2027-06-01T10:00" };
  const { items } = await extractItems(source, { read });
  expect(items[0]).toMatchObject({
    endLocation: null,
    details: [
      { label: "Breakfast", value: "Included" },
      { label: "Ends at", value: "Lisbon Airport" },
    ],
  });
});
