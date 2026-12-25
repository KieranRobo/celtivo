import { z } from "zod";

// What Claude returns for a chat message. A change is a list of named fields, because an add, an edit and a
// removal that each held a whole item would pass the API's limits on nullable fields and size (see
// extraction/items/schema.ts). Nothing here can be null: "" and 0 stand for nothing. Make one live call with
// `pnpm chat` after any change to it.

const actions = ["add", "edit", "remove"] as const;

/** Fields of anything but a flight. */
export const generalFields = [
  "kind",
  "title",
  "startsLocal",
  "endsLocal",
  "timeZone",
  "endTimeZone",
  "location",
  "endLocation",
  "privateDetail",
  "summary",
] as const;
export const sharedFields = [
  "category",
  "provider",
  "reference",
  "people",
  "detail",
  "price",
] as const;
/** Fields of one leg of a flight. */
export const legFields = [
  "airline",
  "flightNumber",
  "departureAirport",
  "departureTime",
  "departureTimeZone",
  "arrivalAirport",
  "arrivalTime",
  "arrivalTimeZone",
] as const;
const fieldNames = [...sharedFields, ...generalFields, ...legFields] as const;
export type FieldName = (typeof fieldNames)[number];

/** Haiku sometimes returns a listed value in other capitals, which the API lets through. */
const anyCase = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(
    (value) =>
      typeof value === "string"
        ? (values.find((known) => known.toLowerCase() === value.toLowerCase()) ?? value)
        : value,
    z.enum(values),
  );

const field = z.object({
  name: anyCase(fieldNames),
  // Not z.int(), whose limits the API refuses.
  leg: z.number().describe("For a field of a flight leg, which leg, from 1. Otherwise 0"),
  label: z
    .string()
    .describe("For detail and privateDetail, what it is, e.g. Bring. Otherwise empty"),
  value: z.string().describe("Empty to clear it"),
});
export type Field = z.infer<typeof field>;

const change = z.object({
  action: anyCase(actions),
  item: z.string().describe("The item's id, e.g. i3. Empty for add"),
  fields: z.array(field).describe("Only what is new or different. Empty for remove"),
});
export type Change = z.infer<typeof change>;

export const answerSchema = z.object({
  changes: z.array(change).describe("Empty unless the message asks for a change"),
  reply: z.string().describe("Plain text for the person"),
  uses: z.array(z.string()).describe("Ids of the items the reply relies on"),
});
export type Answer = z.infer<typeof answerSchema>;

/** The same for the API. */
export function answerFormat() {
  const schema: Record<string, unknown> = z.toJSONSchema(answerSchema);
  delete schema.$schema;
  return { type: "json_schema" as const, schema };
}
