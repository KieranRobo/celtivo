import type { ReviewItem, TripItem } from "@/features/extraction/items/schema";
import { log, type Fields } from "@/lib/log";

import { hideMoney, hider } from "./secrets";

/**
 * Logs a line for each item: which fields it has, which it lacks, and which checks failed. What the
 * fields say is only added with LOG_CONTENT=on, and then never a reference, private detail or price.
 */
export function logItems(event: string, items: TripItem[], extra: (index: number) => Fields) {
  const hideSecrets = hider({
    references: items.map((item) => item.reference),
    privateValues: items.flatMap((item) =>
      item.category === "flight" ? [] : item.privateDetails.map(({ value }) => value),
    ),
    prices: items.map((item) => item.price),
  });
  const hide = (text: string | null) => text && hideMoney(hideSecrets(text));

  for (const [index, item] of items.entries()) {
    const filled = Object.entries(presence(item));
    log.info(
      event,
      {
        ...extra(index),
        category: item.category,
        path: item.path,
        legs: item.category === "flight" ? item.segments.length : null,
        has: filled.flatMap(([name, isFilled]) => (isFilled ? name : [])),
        lacks: filled.flatMap(([name, isFilled]) => (isFilled ? [] : name)),
        // An issue can quote the value it's about, after the colon.
        issues: item.issues.map((issue) => issue.split(":")[0]),
      },
      {
        ...(item.category === "flight"
          ? {
              title: hide(item.provider),
              route: item.segments
                .map(({ departure, arrival }) => `${departure.airport}-${arrival.airport}`)
                .join(" "),
              starts: item.segments.at(0)?.departure.localTime,
              ends: item.segments.at(-1)?.arrival.localTime,
            }
          : {
              title: hide(item.title),
              location: hide(item.location),
              starts: item.startsLocal,
              ends: item.endsLocal,
            }),
        issues: item.issues.map((issue) => hide(issue)!),
      },
    );
  }
}

function presence(item: TripItem): Record<string, boolean> {
  const shared = {
    provider: Boolean(item.provider),
    reference: Boolean(item.reference),
    people: item.people.length > 0,
    details: item.details.length > 0,
    price: item.price !== null,
  };
  if (item.category === "flight") {
    const { segments } = item;
    const inAll = (isFilled: (leg: (typeof segments)[number]) => unknown) =>
      segments.length > 0 && segments.every((leg) => Boolean(isFilled(leg)));
    return {
      ...shared,
      flight_number: inAll((leg) => leg.flightNumber),
      airports: inAll((leg) => leg.departure.airport && leg.arrival.airport),
      departure: inAll((leg) => leg.departure.localTime),
      arrival: inAll((leg) => leg.arrival.localTime),
      time_zones: inAll((leg) => leg.departure.timeZone && leg.arrival.timeZone),
    };
  }
  return {
    ...shared,
    location: Boolean(item.location),
    start: Boolean(item.startsLocal),
    end: Boolean(item.endsLocal),
    time_zone: Boolean(item.timeZone),
    private_details: item.privateDetails.length > 0,
  };
}

/**
 * The names of the fields the uploader changed before adding their items. Entries come back without
 * saying which one they were, so each is compared with the original it differs from least.
 */
export function editedFields(read: ReviewItem[], sent: ReviewItem[]): string[] {
  const edits = sent.map((item) =>
    read
      .map((original) => changedFields(original, item))
      .reduce<string[] | null>((a, b) => (a && a.length <= b.length ? a : b), null),
  );
  return [...new Set(edits.flatMap((names) => names ?? []))];
}

const changedFields = (a: ReviewItem, b: ReviewItem) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (key) => JSON.stringify(sorted(a, key)) !== JSON.stringify(sorted(b, key)),
  );

/** A field's value with its keys in order, as the browser may send them back in another. */
function sorted(item: object, key: string): unknown {
  const sort = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(sort)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value)
              .sort(([x], [y]) => x.localeCompare(y))
              .map(([name, inner]) => [name, sort(inner)]),
          )
        : value;
  return sort((item as Record<string, unknown>)[key]);
}
