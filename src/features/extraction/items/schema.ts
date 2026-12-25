import { z } from "zod";

import {
  generalItemCategories,
  tripItemCategories,
  type Detail,
  type ExtractionPath,
  type FlightLeg,
  type Price,
} from "@/features/trip-items/schema";

// What Claude returns for any kind of trip item, and what we keep after checking it. The
// design and its test results are in docs/product/trip-page.md.
//
// The live API allows at most 16 nullable fields per request on Haiku 5.5 and also limits the
// compiled size, so a schema can pass the count and still be refused. This one uses 13. The
// fields where a wrong guess does little harm (provider, airline, both locations) and the price are plain
// strings, empty when unknown: a price split into amount and currency was refused for size. Prefer
// an entry in `details` to a new nullable field, and make one live call with `pnpm extract` after
// any change here.

const LOCAL_TIME =
  "Local date and time exactly as printed, ISO 8601 without an offset: 2027-02-06T07:15. Date only (2027-02-06) when the email gives no time. Null when there is no date";

const OR_EMPTY = "Empty string when it isn't given";

const detail = z.object({ label: z.string(), value: z.string() });

const price = z
  .string()
  .describe(
    `Total cost of the booking: digits with a decimal point, then the ISO currency code, e.g. 1312.40 GBP. Not a deposit, an excess, a fee paid on the spot or a price per person. ${OR_EMPTY}`,
  );

const legEnd = z.object({
  airport: z.string().nullable().describe("IATA airport code, e.g. LHR"),
  localTime: z.string().nullable().describe(LOCAL_TIME),
  timeZone: z.string().nullable().describe("IANA time zone of this airport, e.g. Europe/London"),
});

const flight = z.object({
  provider: z.string().describe(`Who the booking is with. ${OR_EMPTY}`),
  reference: z.string().nullable().describe("Booking reference / PNR"),
  people: z.array(z.string()).describe("Passenger names exactly as written"),
  segments: z
    .array(
      z.object({
        airline: z.string().describe(OR_EMPTY),
        flightNumber: z.string().nullable().describe("Carrier code and number, e.g. BA342"),
        departure: legEnd,
        arrival: legEnd,
      }),
    )
    .describe(
      "Every flight leg in the booking, in travel order, including connections and returns",
    ),
  details: z.array(detail).describe("Other useful facts, e.g. baggage"),
  price,
});

const item = z.object({
  category: z.enum(generalItemCategories),
  kind: z
    .string()
    .describe("Short lower-case description of what this is, e.g. car rental, ski lesson, ferry"),
  title: z.string().describe("Short name for the group, e.g. Hotel Sol, Málaga"),
  provider: z.string().describe(`Who the booking is with. ${OR_EMPTY}`),
  reference: z.string().nullable().describe("Booking or order reference"),
  startsLocal: z.string().nullable().describe(LOCAL_TIME),
  endsLocal: z.string().nullable().describe(LOCAL_TIME),
  timeZone: z.string().nullable().describe("IANA time zone of the place, e.g. Europe/Madrid"),
  location: z
    .string()
    .describe(`Address or meeting point. For a ride, only where it leaves from. ${OR_EMPTY}`),
  endLocation: z
    .string()
    .describe("For a ride, where it arrives: place, then exact stop. Otherwise an empty string"),
  people: z.array(z.string()).describe("People named on the booking, exactly as written"),
  details: z.array(detail).describe("Any other fact the group would find useful, one per entry"),
  privateDetails: z
    .array(detail)
    .describe(
      "Ticket, voucher and order numbers, door and lockbox codes, wifi passwords, booking PINs",
    ),
  price,
  summary: z.string().describe("One or two plain sentences for the group"),
  endTimeZone: z
    .string()
    .nullable()
    .describe(
      "IANA time zone where it ends, only when that differs from timeZone, such as a ferry to another country",
    ),
});

/** Claude's answer. `parts` comes first so that it lists the plans before filling them in. */
export const extractionSchema = z.object({
  parts: z
    .array(z.object({ category: z.enum(tripItemCategories), name: z.string() }))
    .describe(
      "First, every separate confirmed plan in the email, one short name each. A flight booking is one part, all its legs together",
    ),
  flights: z.array(flight).describe("One entry for each flight part"),
  items: z.array(item).describe("One entry for every other part, in the same order"),
  uncertain: z
    .array(z.string())
    .describe(
      "Anything you inferred, or that is cropped or hard to read, in a few words each. Empty when everything is plainly shown",
    ),
});

/**
 * The same schema for the API. The SDK's `zodOutputFormat` isn't used because it moves enums
 * into descriptions, which leaves the categories unenforced.
 */
export function extractionFormat() {
  const schema: Record<string, unknown> = z.toJSONSchema(extractionSchema);
  delete schema.$schema;
  return { type: "json_schema" as const, schema };
}

/**
 * An item as the uploader's edits come back: Claude's own shape, so it gets the same checks. A page opened
 * before `endLocation` was added doesn't send it.
 */
export const reviewItemSchema = z.discriminatedUnion("category", [
  flight.extend({ category: z.literal("flight") }),
  item.extend({ endLocation: z.string().default("") }),
]);
export type ReviewItem = z.infer<typeof reviewItemSchema>;

export type RawExtraction = z.infer<typeof extractionSchema>;
export type RawItem = RawExtraction["items"][number];
type RawLeg = RawExtraction["flights"][number]["segments"][number];
/** `at` is set only on times from schema.org markup, whose offsets give the exact instant. */
export type RawLegEnd = RawLeg["departure"] & { at?: string };
export type RawFlight = Omit<RawExtraction["flights"][number], "segments"> & {
  segments: (Omit<RawLeg, "departure" | "arrival"> & {
    departure: RawLegEnd;
    arrival: RawLegEnd;
  })[];
  path?: ExtractionPath;
};

type TripItemBase = {
  provider: string | null;
  /** Private, like `privateDetails`: hidden wherever it turns up in text the group reads. */
  reference: string | null;
  people: string[];
  details: Detail[];
  /** Private too: kept for splitting expenses later. */
  price: Price | null;
  path: ExtractionPath;
  /** What our checks found wrong. The bad field is blanked and the item kept. */
  issues: string[];
};

export type FlightItem = TripItemBase & { category: "flight"; segments: FlightLeg[] };

export type GeneralItem = TripItemBase & {
  category: (typeof generalItemCategories)[number];
  kind: string;
  title: string;
  summary: string;
  location: string | null;
  /** Where a journey ends, if it's known separately from where it starts. */
  endLocation: string | null;
  /** As printed, like a leg's `localTime`. */
  startsLocal: string | null;
  endsLocal: string | null;
  timeZone: string | null;
  /** Only when it ends in another zone, like a ferry to Morocco. */
  endTimeZone: string | null;
  startsAt: string | null;
  endsAt: string | null;
  privateDetails: Detail[];
};

export type TripItem = FlightItem | GeneralItem;
