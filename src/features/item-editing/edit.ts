import type { ReviewItem, TripItem } from "@/features/extraction/items/schema";
import { PRIVATE_IN_SHARED } from "@/features/extraction/items/validate";
import { changedFields } from "@/features/trip-items/changed-fields";
import type { Detail, FlightLeg, LegEnd } from "@/features/trip-items/schema";
import { hideInItem, hider, sharedTextFields, type Secrets } from "@/features/trip-items/secrets";
import { checkReviewItems, toReviewItem } from "@/features/uploads/review";

import type { EditView, ItemEdit } from "./schema";

type Hide = (text: string) => string;

/** What the edit form may show: the item as the group reads it, and which private values it has. */
export function toEditView(stored: TripItem, version: number, tripSecrets: Secrets): EditView {
  const hide = hider(tripSecrets);
  return {
    version,
    item: asShown(stored, hide),
    kept: {
      reference: stored.reference !== null,
      price: stored.price !== null,
      privateDetails: privateDetailsOf(stored).map(({ label }, index) => ({
        index,
        kind: kindOf(label),
        value: null,
      })),
    },
    // An issue quotes the value that failed, and a reference can turn up where a flight number should be.
    issues: stored.issues.map((issue) =>
      hide(issue.replace(/can't use "[^]*"$/, "we couldn't use what the booking says")),
    ),
  };
}

function asShown(stored: TripItem, hide: Hide): ReviewItem {
  const item = { ...hideInItem(toReviewItem(stored), hide), reference: null, price: "" };
  return item.category === "flight" ? item : { ...item, privateDetails: [] };
}

const privateDetailsOf = (item: TripItem): Detail[] =>
  item.category === "flight" ? [] : item.privateDetails;

const KINDS: [RegExp, string][] = [
  [/wi-?fi|network|internet/i, "Wifi"],
  [/\bpins?\b/i, "PIN"],
  [/door|gate|lock|key|entry|entrance|access|alarm/i, "Door or entry code"],
  [/password|passcode/i, "Password"],
  [/code/i, "Code"],
];
const kindOf = (label: string) =>
  KINDS.find(([pattern]) => pattern.test(label))?.[1] ?? "Private detail";

export type Applied = {
  item: TripItem;
  /** What has to be put right before it can be saved. */
  problems: string[];
  isTextHidden: boolean;
};

/**
 * An edit put through the same checks as an upload's, with the stored values the editor couldn't see put
 * back. Someone has now looked at it, so nothing is left to flag: what can't be right is a problem instead.
 */
export function applyEdit(stored: TripItem, edit: ItemEdit, tripSecrets: Secrets): Applied {
  const before = toReviewItem(stored);
  const shown = asShown(stored, hider(tripSecrets));
  const changed = new Set(changedFields(shown, edit.item));

  // "[hidden]" left alone in the form stands for text that's stored: keep that, not the word.
  const restored = { ...edit.item } as Record<string, unknown>;
  for (const field of [...sharedTextFields, "details"] as const) {
    if (field in edit.item && !changed.has(field)) {
      restored[field] = (before as Record<string, unknown>)[field];
    }
  }
  const sent = restored as ReviewItem;
  if (sent.category === "flight" && stored.category === "flight") {
    sent.segments = sent.segments.map((leg) => ({
      ...leg,
      departure: withInstant(leg.departure, stored.segments, "departure"),
      arrival: withInstant(leg.arrival, stored.segments, "arrival"),
    }));
  }

  const { items, problems } = checkReviewItems([sent]);
  const [checked] = items;
  const item = withKept(checked, stored, edit);

  const hide = hider(mergeSecrets(tripSecrets, secretsOf(item)));
  const hidden = hideInItem(item, hide);
  const safe = { ...item } as Record<string, unknown>;
  for (const field of [...sharedTextFields, "details"] as const) {
    if (changed.has(field) && field in hidden) {
      safe[field] = (hidden as unknown as Record<string, unknown>)[field];
    }
  }
  const result = hideNames(safe as TripItem, stored, hide);
  return {
    item: { ...result, path: stored.path, issues: [] },
    problems: problems.flatMap(({ messages }) => messages),
    isTextHidden:
      checked.issues.includes(PRIVATE_IN_SHARED) || changedFields(result, item).length > 0,
  };
}

/** Names aren't searched for private values when they're read, so only new ones are here. */
function hideNames(item: TripItem, stored: TripItem, hide: Hide): TripItem {
  const people = item.people.map((name) => (stored.people.includes(name) ? name : hide(name)));
  if (item.category !== "flight") return { ...item, people };
  const known = stored.category === "flight" ? stored.segments.map((leg) => leg.airline) : [];
  const segments = item.segments.map((leg) => ({
    ...leg,
    airline: leg.airline && (known.includes(leg.airline) ? leg.airline : hide(leg.airline)),
  }));
  return { ...item, people, segments };
}

/**
 * A time nobody changed keeps its exact instant, which an airline's markup can give without naming a
 * zone. Any other is worked out again from what's printed.
 */
function withInstant<T extends Omit<LegEnd, "at">>(
  end: T,
  legs: FlightLeg[],
  side: "departure" | "arrival",
): T & { at?: string } {
  const same = legs
    .map((leg) => leg[side])
    .find(
      ({ airport, localTime, timeZone }) =>
        airport === end.airport && localTime === end.localTime && timeZone === end.timeZone,
    );
  return same?.at ? { ...end, at: same.at } : end;
}

function withKept(checked: TripItem, stored: TripItem, { kept }: ItemEdit): TripItem {
  const item = {
    ...checked,
    reference: kept.reference ? stored.reference : checked.reference,
    price: kept.price ? stored.price : checked.price,
  };
  if (item.category === "flight") return item;
  const old = privateDetailsOf(stored).flatMap((detail, index) => {
    const choice = kept.privateDetails.find((entry) => entry.index === index);
    if (!choice) return [];
    if (choice.value === null) return [detail];
    const value = choice.value.trim();
    return value ? [{ ...detail, value }] : [];
  });
  return { ...item, privateDetails: [...old, ...item.privateDetails] };
}

function secretsOf(item: TripItem): Secrets & { prices: (typeof item.price)[] } {
  return {
    references: [item.reference],
    privateValues: privateDetailsOf(item).map(({ value }) => value),
    prices: [item.price],
  };
}

const mergeSecrets = (a: Secrets, b: Secrets): Secrets => ({
  references: [...a.references, ...b.references],
  privateValues: [...a.privateValues, ...b.privateValues],
  prices: [...(a.prices ?? []), ...(b.prices ?? [])],
});

/** The private values an edit replaced or cleared, or null when it kept them all. */
export function droppedSecrets(before: TripItem, after: TripItem): Secrets | null {
  const [old, now] = [secretsOf(before), secretsOf(after)];
  const references = old.references.filter((value) => value && !now.references.includes(value));
  const privateValues = old.privateValues.filter((value) => !now.privateValues.includes(value));
  const prices = old.prices.filter(
    (price) =>
      price && (price.minor !== after.price?.minor || price.currency !== after.price?.currency),
  );
  return references.length + privateValues.length + prices.length > 0
    ? { references, privateValues, prices }
    : null;
}
