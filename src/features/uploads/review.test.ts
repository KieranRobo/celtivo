import { describe, expect, it } from "vitest";

import {
  reviewItemSchema,
  type GeneralItem,
  type RawFlight,
  type RawItem,
  type ReviewItem,
} from "@/features/extraction/items/schema";
import { validateItems } from "@/features/extraction/items/validate";

import { checkReviewItems, toReviewItem } from "./review";

const ferry: RawItem = {
  category: "transport",
  kind: "ferry",
  title: "Ferry to Tangier",
  provider: "",
  reference: "T0B-6618",
  startsLocal: "2027-06-12T09:00",
  endsLocal: "2027-06-12T09:00",
  timeZone: "Europe/Madrid",
  endTimeZone: "Africa/Casablanca",
  location: "Tarifa port",
  endLocation: "",
  people: ["Sam Smith"],
  details: [{ label: "Bring", value: "Passport" }],
  privateDetails: [{ label: "Gate code", value: "5519#" }],
  price: "176.00 EUR",
  summary: "Foot passengers.",
};
const flight: RawFlight = {
  provider: "Ryanair",
  reference: "BO8I1Q",
  people: ["Jack Doyle"],
  segments: [
    {
      airline: "",
      flightNumber: "FR7052",
      departure: { airport: "DUB", localTime: "2027-06-11T16:20", timeZone: "Europe/Dublin" },
      arrival: { airport: "AGP", localTime: "2027-06-11T20:15", timeZone: "Europe/Madrid" },
    },
  ],
  details: [],
  price: "",
};
const read = validateItems([flight], [ferry]);
const reviewFlight = toReviewItem(read[0]) as Extract<ReviewItem, { category: "flight" }>;
const reviewFerry = toReviewItem(read[1]) as RawItem;

describe("reviewing what was read", () => {
  it("changes nothing when nothing is edited, whatever the order", () => {
    expect(checkReviewItems([reviewFlight, reviewFerry])).toEqual({ items: read, problems: [] });
    expect(checkReviewItems([reviewFerry, reviewFlight]).items).toEqual([read[1], read[0]]);
  });

  it("keeps where a journey ends, and copes with a result or page from before there was one", () => {
    const [item] = validateItems([], [{ ...ferry, endLocation: " Tangier Ville " }]);
    expect(item).toMatchObject({ location: "Tarifa port", endLocation: "Tangier Ville" });
    expect(toReviewItem(item)).toMatchObject({ endLocation: "Tangier Ville" });

    // JSON leaves undefined out, as an older result or page does.
    const without = (item: object) =>
      JSON.parse(JSON.stringify({ ...item, endLocation: undefined }));
    expect(toReviewItem(without(read[1]))).toMatchObject({ endLocation: "" });
    expect(reviewItemSchema.parse(without(reviewFerry))).toMatchObject({ endLocation: "" });
  });

  it("writes the price as it's typed, whatever the currency's decimals", () => {
    const price = (raw: string) =>
      toReviewItem(validateItems([], [{ ...ferry, price: raw }])[0]).price;
    expect(["176.00 EUR", "0.05 GBP", "12000 JPY"].map(price)).toEqual([
      "176.00 EUR",
      "0.05 GBP",
      "12000 JPY",
    ]);
  });

  it("reports an edit it can't use, against the entry it's in", () => {
    const [leg] = reviewFlight.segments;
    const arrival = { ...leg.arrival, airport: "Malaga" };
    const { problems } = checkReviewItems([
      { ...reviewFerry, endsLocal: "2027-06-11", title: " ", price: "lots" },
      { ...reviewFlight, segments: [{ ...leg, arrival }] },
      reviewFerry,
    ]);
    expect(problems).toEqual([
      {
        index: 0,
        messages: ["price: can't use it", "title: it needs one"],
      },
      { index: 1, messages: [`leg 1 arrival airport: can't use "MALAGA"`] },
    ]);
  });

  it("hides a reference or door code that an edit puts where the group reads", () => {
    const { items, problems } = checkReviewItems([
      { ...reviewFerry, title: "Ferry T0B-6618", summary: "Gate 5519#" },
    ]);
    expect(problems).toEqual([]);
    expect(items[0]).toMatchObject({ title: "Ferry [hidden]", summary: "Gate [hidden]" });
  });

  it("keeps ticket numbers private through confirming, and still shows them to the uploader", () => {
    const [coach] = validateItems(
      [],
      [
        {
          ...ferry,
          reference: "B00000001",
          summary: "Ticket numbers are B00000001, B00000002 and B00000003.",
          details: [{ label: "Voucher", value: "PR000001" }],
        },
      ],
    );
    const shown = toReviewItem(coach) as RawItem;
    expect(shown.privateDetails.map(({ value }) => value)).toEqual([
      "5519#",
      "B00000002",
      "B00000003",
      "PR000001",
    ]);

    // They type one back in where the group reads.
    const edited = { ...shown, details: [{ label: "Bono", value: "PR000009" }] };
    const [confirmed] = checkReviewItems([edited]).items;
    const { reference, privateDetails, ...shared } = confirmed as GeneralItem;
    expect(JSON.stringify(shared)).not.toMatch(/B0000|PR0000/);
    expect(reference).toBe("B00000001");
    expect(privateDetails).toContainEqual({ label: "Bono", value: "PR000009" });
  });
});
