import { tripItemCategories } from "@/features/trip-items/schema";

import { isJourney } from "@/features/trip-board/kinds";
import { log } from "@/lib/log";

import { MAX_CALLS_PER_READ, type AiUsage, type OnAiCall } from "../ai";
import type { ReadItems } from "./claude";
import { applyFlightMarkup } from "./markup";
import type { ExtractionSource, TripContext } from "./prompt";
import type { RawExtraction, RawItem, TripItem } from "./schema";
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
 * database. `onCall` hears about each Claude call as it happens, even when this then throws.
 * With `maxCalls` at 1 a missing part isn't tried again, only reported.
 */
export async function extractItems(
  source: ExtractionSource,
  {
    read,
    trip,
    onCall,
    maxCalls = MAX_CALLS_PER_READ,
  }: { read: ReadItems; trip?: TripContext; onCall?: OnAiCall; maxCalls?: number },
): Promise<ItemExtraction> {
  let { output, usage } = await read(source, trip, onCall);
  let missing = missingParts(output);
  let calls = 1;

  if (missing.length > 0) {
    // Only the categories: the rest of a missing part is its name.
    const categories = missing.map((part) => part.split(":")[0]);
    log.warn("read.incomplete", { missing: categories, retrying: maxCalls > 1 });
  }
  if (missing.length > 0 && maxCalls > 1) {
    const retry = await read(source, trip, onCall);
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
    items: validateItems(flights, output.items.map(keepReturnPlace)),
    uncertain: output.uncertain,
    missing,
    usage,
    calls,
  };
}

/** Only journeys have a place of their own to end at. A hire car that goes back elsewhere says so in its details. */
function keepReturnPlace(item: RawItem): RawItem {
  const value = item.endLocation.trim();
  if (!value || value === item.location.trim() || isJourney(item)) return item;
  return { ...item, details: [...item.details, { label: "Ends at", value }] };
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
