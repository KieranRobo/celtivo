import type { RawFlight, RawItem, ReviewItem, TripItem } from "@/features/extraction/items/schema";
import { validateItems } from "@/features/extraction/items/validate";
import { isContradiction, type Price } from "@/features/trip-items/schema";
import { currencyDecimals } from "@/features/trip-items/secrets";

import type { EntryProblem } from "./schema";

/** A checked item in the shape Claude gave it, for the uploader to edit. */
export function toReviewItem(item: TripItem): ReviewItem {
  const price = item.price ? formatPrice(item.price) : "";
  if (item.category === "flight") {
    const { category, reference, people, details } = item;
    const segments = item.segments.map((leg) => ({
      airline: leg.airline ?? "",
      flightNumber: leg.flightNumber,
      departure: withoutInstant(leg.departure),
      arrival: withoutInstant(leg.arrival),
    }));
    return {
      category,
      provider: item.provider ?? "",
      reference,
      people,
      segments,
      details,
      price,
    };
  }
  return {
    category: item.category,
    kind: item.kind,
    title: item.title,
    provider: item.provider ?? "",
    reference: item.reference,
    startsLocal: item.startsLocal,
    endsLocal: item.endsLocal,
    timeZone: item.timeZone,
    endTimeZone: item.endTimeZone,
    location: item.location ?? "",
    // Uploads read before there was one don't have it.
    endLocation: item.endLocation ?? "",
    people: item.people,
    details: item.details,
    privateDetails: item.privateDetails,
    price,
    summary: item.summary,
  };
}

/**
 * Puts the uploader's edits through the same checks as Claude's answer, in the order given. A value
 * the checks would blank or that can't be right is a problem to fix, not something to drop quietly.
 */
export function checkReviewItems(reviewed: ReviewItem[]): {
  items: TripItem[];
  problems: EntryProblem[];
} {
  const flights: RawFlight[] = [];
  const general: RawItem[] = [];
  const order: { list: "flights" | "general"; at: number }[] = reviewed.map((item) => {
    if (item.category === "flight") return { list: "flights", at: flights.push(item) - 1 };
    return { list: "general", at: general.push(item) - 1 };
  });

  const checked = validateItems(flights, general);
  const items = order.map(({ list, at }) => checked[list === "flights" ? at : flights.length + at]);
  const problems = items.flatMap((item, index) => {
    const messages = item.issues.filter(
      (issue) => /can't use/.test(issue) || isContradiction(issue),
    );
    if (item.category !== "flight" && !item.title) messages.push("title: it needs one");
    return messages.length > 0 ? [{ index, messages }] : [];
  });
  return { items, problems };
}

function withoutInstant({
  airport,
  localTime,
  timeZone,
}: { [K in "airport" | "localTime" | "timeZone"]: string | null }) {
  return { airport, localTime, timeZone };
}

/** 131240 pence → "1312.40 GBP". */
function formatPrice({ minor, currency }: Price): string {
  const decimals = currencyDecimals(currency);
  return `${(minor / 10 ** decimals).toFixed(decimals)} ${currency}`;
}
