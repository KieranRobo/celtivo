import type { AiUsage } from "../ai";
import type { ReadItems } from "./claude";
import { applyFlightMarkup } from "./markup";
import type { ExtractionSource, TripContext } from "./prompt";
import { tripItemCategories, type RawExtraction, type TripItem } from "./schema";
import { validateItems } from "./validate";

export type ItemExtraction = {
  items: TripItem[];
  /** What Claude inferred or could barely read, in its own words. */
  uncertain: string[];
  /** Plans Claude listed but never filled in, even after a retry: someone should look. */
  missing: string[];
  /** Tokens across every call made. */
  usage: AiUsage;
  calls: number;
};

/**
 * Reads any kind of trip item from an email, images or pasted text, without touching the
 * database. The app doesn't use this yet: its job still runs `extractBookings`, until there is
 * a table to put these in (phase 2c in docs/product/roadmap.md).
 */
export async function extractItems(
  source: ExtractionSource,
  { read, trip }: { read: ReadItems; trip?: TripContext },
): Promise<ItemExtraction> {
  let { output, usage } = await read(source, trip);
  let missing = missingParts(output);
  let calls = 1;

  if (missing.length > 0) {
    const retry = await read(source, trip);
    calls++;
    usage = {
      model: usage.model,
      inputTokens: usage.inputTokens + retry.usage.inputTokens,
      outputTokens: usage.outputTokens + retry.usage.outputTokens,
    };
    const stillMissing = missingParts(retry.output);
    if (stillMissing.length < missing.length) {
      output = retry.output;
      missing = stillMissing;
    }
  }

  const flights =
    source.type === "email"
      ? applyFlightMarkup(output.flights, source.email.schemaOrg)
      : output.flights;
  return {
    items: validateItems(flights, output.items),
    uncertain: output.uncertain,
    missing,
    usage,
    calls,
  };
}

/**
 * Names the parts Claude listed in a category that came back with fewer entries. More entries
 * than parts is fine: nothing was lost, and a stray door code gets an item of its own.
 */
export function missingParts({ parts, flights, items }: RawExtraction): string[] {
  return tripItemCategories.flatMap((category) => {
    const listed = parts.filter((part) => part.category === category);
    const filled =
      category === "flight"
        ? flights.length
        : items.filter((item) => item.category === category).length;
    return filled < listed.length
      ? [`${category}: ${listed.map((part) => part.name).join(", ")}`]
      : [];
  });
}
