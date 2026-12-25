import type { ReviewItem, TripItem } from "@/features/extraction/items/schema";
import { changedFields } from "@/features/trip-items/changed-fields";
import type { Detail, FlightLeg, LegEnd } from "@/features/trip-items/schema";
import {
  bookingNumbersIn,
  hideInItem,
  hider,
  issueForGroup,
  sharedTextFields,
  type Secrets,
} from "@/features/trip-items/secrets";
import { checkReviewItems, toReviewItem } from "@/features/uploads/review";

import type { EditView, ItemEdit } from "./schema";

type Hide = (text: string) => string;

/** What the edit form may show: the item as the group reads it, and which private values it has. */
export function toEditView(
  stored: TripItem,
  version: number,
  tripSecrets: Secrets,
): Omit<EditView, "who"> {
  const hide = hider(tripSecrets);
  return {
    version,
    item: asShown(stored, tripSecrets),
    kept: {
      reference: stored.reference !== null,
      price: stored.price !== null,
      privateDetails: privateDetailsOf(stored).map(({ label }, index) => ({
        index,
        kind: kindOf(label),
        value: null,
      })),
    },
    issues: stored.issues.map((issue) => issueForGroup(issue, hide)),
  };
}

/** Hidden as `listSharedItems` does for the page, so the form shows nothing the page doesn't. */
function asShown(stored: TripItem, tripSecrets: Secrets): ReviewItem {
  const hide = hider(tripSecrets);
  const hideInName = hider({ ...tripSecrets, privateValues: [] });
  const item = {
    ...hideInItem(toReviewItem(stored), hide),
    people: stored.people.map(hideInName),
    reference: null,
    price: "",
  };
  if (item.category !== "flight") return { ...item, privateDetails: [] };
  return {
    ...item,
    segments: item.segments.map((leg) => ({ ...leg, airline: leg.airline && hide(leg.airline) })),
  };
}

const privateDetailsOf = (item: TripItem): Detail[] =>
  item.category === "flight" ? [] : item.privateDetails;

const KINDS: [RegExp, string][] = [
  [/wi-?fi|network|internet/i, "Wifi"],
  [/\bpins?\b/i, "PIN"],
  [/door|gate|lock|key|entry|entrance|access|alarm/i, "Door or entry code"],
  [/password|passcode/i, "Password"],
  [/ticket|voucher|booking|order|reservation|confirmation/i, "Ticket or booking number"],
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
  const shown = asShown(stored, tripSecrets);
  const changed = new Set(changedFields(shown, edit.item));

  const sent = structuredClone(edit.item);
  if (sent.category === "flight" && stored.category === "flight") {
    sent.segments = sent.segments.map((leg) => ({
      ...leg,
      departure: withInstant(leg.departure, stored.segments, "departure"),
      arrival: withInstant(leg.arrival, stored.segments, "arrival"),
    }));
  }
  const { items, problems } = checkReviewItems([sent]);
  const item = withKept(items[0], stored, edit);

  const hide = hider(mergeSecrets(tripSecrets, secretsOf(item)));
  const hidden = hideInItem(item, hide) as unknown as Record<string, unknown>;
  const text: Record<string, unknown> = {};
  for (const field of [...sharedTextFields, "details"] as const) {
    // One that's empty stays empty: a coach that's now a hire car has no drop-off, whatever is stored.
    if (((item as Record<string, unknown>)[field] ?? null) === null) continue;
    // "[hidden]" left alone in the form stands for text that's stored: keep that, not the word.
    text[field] = changed.has(field) ? hidden[field] : (stored as Record<string, unknown>)[field];
  }
  const safe = hideNames({ ...item, ...text } as TripItem, stored, shown, hide);

  // What was typed, against the same with private values hidden: what's already stored doesn't count.
  const typed = changedFields(edit.item, hideInItem(edit.item, hide));
  const isTextHidden =
    typed.some((field) => changed.has(field)) || safe.people.some(isNewlyHidden(edit.item.people));
  return {
    item: { ...keepLostNumbers(safe, stored, edit), path: stored.path, issues: [] },
    problems: problems.flatMap(({ messages }) => messages),
    isTextHidden: isTextHidden || hasHiddenAirline(safe, edit.item),
  };
}

/**
 * "Looks right": the same as opening the form and saving it untouched, so it goes through the same
 * checks. What can't be right is a problem here too.
 */
export function acceptAsIs(stored: TripItem, tripSecrets: Secrets): Applied {
  return applyEdit(stored, toEditView(stored, 0, tripSecrets), tripSecrets);
}

const isNewlyHidden = (typed: string[]) => (name: string) =>
  name.includes("[hidden]") && !typed.some((other) => other.trim() === name);

const hasHiddenAirline = (item: TripItem, typed: ReviewItem) =>
  item.category === "flight" &&
  typed.category === "flight" &&
  item.segments
    .map(({ airline }) => airline ?? "")
    .some(isNewlyHidden(typed.segments.map(({ airline }) => airline)));

/** Names left as shown keep what's stored. Only new ones are searched for private values. */
function hideNames(item: TripItem, stored: TripItem, shown: ReviewItem, hide: Hide): TripItem {
  const people = item.people.map((name) => stored.people[shown.people.indexOf(name)] ?? hide(name));
  if (item.category !== "flight" || stored.category !== "flight" || shown.category !== "flight") {
    return { ...item, people } as TripItem;
  }
  const shownAirlines = shown.segments.map(({ airline }) => airline);
  const segments = item.segments.map((leg) => {
    if (!leg.airline) return leg;
    const known = stored.segments[shownAirlines.indexOf(leg.airline)]?.airline;
    return { ...leg, airline: known ?? hide(leg.airline) };
  });
  return { ...item, people, segments };
}

/**
 * Items stored before ticket numbers were kept out of shared text can hold some there. The editor sees
 * "[hidden]", or nothing, so one that goes with the text around it moves to the private details. A flight
 * has none, and loses it, as it does when it's read.
 */
function keepLostNumbers(item: TripItem, stored: TripItem, edit: ItemEdit): TripItem {
  if (item.category === "flight") return item;
  const cleared = [
    edit.kept.reference ? null : stored.reference,
    ...privateDetailsOf(stored).map(({ value }) => value),
  ];
  const known = new Set(
    [
      item.reference,
      ...cleared,
      ...item.privateDetails.map(({ value }) => value),
      ...bookingNumbersIn(item).map(({ value }) => value),
    ].map(squash),
  );
  const lost = bookingNumbersIn(stored)
    .filter(({ value }) => !known.has(squash(value)))
    .map(({ label, value }) => ({ label, value: value.replace(/\s+/g, "") }));
  return { ...item, privateDetails: [...item.privateDetails, ...lost] };
}

const squash = (value: string | null) => value?.replace(/\s+/g, "").toUpperCase() ?? "";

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
  // A ticket number typed into shared text was moved here, but it may be one that's already kept.
  const known = [item.reference, ...old.map(({ value }) => value)].map(squash);
  const added = item.privateDetails.filter(({ value }) => !known.includes(squash(value)));
  return { ...item, privateDetails: [...old, ...added] };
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

/**
 * The private values an edit replaced or cleared, or null when it kept them all. A ticket number that was
 * only in shared text counts once it's gone from there, as nothing would hide it elsewhere.
 */
export function droppedSecrets(before: TripItem, after: TripItem): Secrets | null {
  const [old, now] = [before, after].map((item) => ({
    ...secretsOf(item),
    references: [item.reference, ...bookingNumbersIn(item).map(({ value }) => value)].filter(
      (value) => value !== null,
    ),
  }));
  const kept = new Set(now.references.map(squash));
  const references = old.references.filter((value) => !kept.has(squash(value)));
  const privateValues = old.privateValues.filter((value) => !now.privateValues.includes(value));
  const prices = old.prices.filter(
    (price) =>
      price && (price.minor !== after.price?.minor || price.currency !== after.price?.currency),
  );
  return references.length + privateValues.length + prices.length > 0
    ? { references, privateValues, prices }
    : null;
}
