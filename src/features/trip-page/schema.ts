import { z } from "zod";

// The page plan: which blocks the trip page shows, in what order, with Claude's notes. It holds item
// ids and words only. Every fact on the page is read from Postgres when the page is opened. The
// design and its test results are in docs/product/trip-page.md.
//
// The live API limits nullable fields and the compiled size (see extraction/items/schema.ts), so
// make a live call after any change here.

const ids = z.array(z.string()).describe("Item ids, such as i1");
const note = z
  .string()
  .nullable()
  .describe("One short remark that adds something the block doesn't already show, or null");

// A plain union: a discriminated one becomes "oneOf" in JSON schema, which the live API refuses.
const block = z.union([
  z
    .object({ type: z.literal("alert"), text: z.string(), itemIds: ids })
    .describe("A clash between items, in words, with the id of every item involved"),
  z
    .object({ type: z.literal("arrivals"), itemIds: ids })
    .describe("Who lands and leaves when; flights only"),
  z
    .object({ type: z.literal("stay"), itemId: z.string(), note })
    .describe("One place to stay: address, check-in, check-out"),
  z
    .object({ type: z.literal("timeline"), title: z.string(), itemIds: ids })
    .describe("Several items in date order"),
  z
    .object({
      type: z.literal("card"),
      itemId: z.string(),
      detailLabels: z
        .array(z.string())
        .describe("Labels from this item's details worth showing, copied exactly"),
      note,
    })
    .describe("Any single item"),
  z
    .object({
      type: z.literal("checklist"),
      title: z.string(),
      entries: z.array(z.object({ text: z.string(), itemIds: ids })),
    })
    .describe("Things to bring or do, each with the items it comes from"),
]);

/** Claude's answer, before our checks. */
export const rawPlanSchema = z.object({
  headline: z.string().describe("One line on where the trip stands, under 90 characters"),
  blocks: z.array(block),
});

export type RawPlan = z.infer<typeof rawPlanSchema>;
export type Block = RawPlan["blocks"][number];

/** A plan that passed our checks. The headline is null when it had to be removed. */
export type Plan = { headline: string | null; blocks: Block[] };

/** The schema for the API. See `extractionFormat` for why the SDK's Zod helper isn't used. */
export function planFormat() {
  const schema: Record<string, unknown> = z.toJSONSchema(rawPlanSchema);
  delete schema.$schema;
  return { type: "json_schema" as const, schema };
}
