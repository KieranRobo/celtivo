import { isJourney } from "@/features/trip-board/kinds";
import type { Detail, FlightLeg, LegEnd, Price } from "@/features/trip-items/schema";
import {
  bookingNumbersIn,
  currencyDecimals,
  hideInItem,
  hider,
  isPriceDetail,
} from "@/features/trip-items/secrets";

import { isTimeZone, normalizeLocalTime, zonedTimeToInstant } from "../time";
import type { FlightItem, GeneralItem, RawFlight, RawItem, RawLegEnd, TripItem } from "./schema";

// Structured outputs guarantee the shape of Claude's answer, not its sense. These checks blank
// a field that can't be right, keep the item, and say what happened in `issues`.

/** Checks everything read from one source, then hides private values across all of it. */
export function validateItems(flights: RawFlight[], items: RawItem[]): TripItem[] {
  return hideSecrets([...flights.map(validateFlight), ...items.map(validateItem)]);
}

function validateFlight(raw: RawFlight): FlightItem {
  const issues: string[] = [];
  const seen = new Set<string>();
  const segments: FlightLeg[] = [];

  for (const [index, segment] of raw.segments.entries()) {
    const name = `leg ${index + 1}`;
    const legIssues: string[] = [];
    const flightNumber = checked(
      squash(segment.flightNumber),
      /^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/,
      `${name} flight number`,
      legIssues,
    );
    const departure = legEnd(segment.departure, `${name} departure`, legIssues);
    const arrival = legEnd(segment.arrival, `${name} arrival`, legIssues);
    if (!segment.flightNumber) legIssues.push(`${name}: no flight number`);
    if (endsBeforeStart(departure, arrival)) legIssues.push(`${name}: arrives before it departs`);

    // Some emails repeat every leg for each passenger.
    const key = [flightNumber, departure.airport, arrival.airport, departure.localTime].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    segments.push({ airline: clean(segment.airline), flightNumber, departure, arrival });
    issues.push(...legIssues);
  }
  if (segments.length === 0) issues.push("no flight legs");

  // Travel order, unless a leg has no instant to sort by: then Claude's order stands.
  if (segments.every((segment) => segment.departure.at)) {
    segments.sort((a, b) => a.departure.at!.localeCompare(b.departure.at!));
  }

  return {
    category: "flight",
    provider: clean(raw.provider),
    reference: squash(raw.reference),
    people: names(raw.people),
    segments,
    details: sharedDetails(raw.details),
    price: price(raw.price, issues),
    path: raw.path ?? "ai",
    issues,
  };
}

function validateItem(raw: RawItem): GeneralItem {
  const issues: string[] = [];
  const timeZone = zone(raw.timeZone, "time zone", issues);
  const endZone = zone(raw.endTimeZone, "end time zone", issues) ?? timeZone;
  const starts = when(raw.startsLocal, timeZone, "start", issues);
  const ends = when(raw.endsLocal, endZone, "end", issues);
  if (endsBeforeStart({ ...starts, timeZone }, { ...ends, timeZone: endZone })) {
    issues.push("ends before it starts");
  }

  return {
    category: raw.category,
    kind: raw.kind.trim(),
    title: raw.title.trim(),
    summary: raw.summary.trim(),
    provider: clean(raw.provider),
    reference: clean(raw.reference),
    location: clean(raw.location),
    // Only a journey ends somewhere else. The forms don't offer it for anything else either.
    endLocation: isJourney(raw) ? clean(raw.endLocation) : null,
    startsLocal: starts.localTime,
    endsLocal: ends.localTime,
    timeZone,
    endTimeZone: endZone === timeZone ? null : endZone,
    startsAt: starts.at,
    endsAt: ends.at,
    people: names(raw.people),
    details: sharedDetails(raw.details),
    privateDetails: details(raw.privateDetails),
    price: price(raw.price, issues),
    path: "ai",
    issues,
  };
}

function legEnd(raw: RawLegEnd, name: string, issues: string[]): LegEnd {
  const timeZone = zone(raw.timeZone, `${name} time zone`, issues);
  const { localTime, at } = when(raw.localTime, timeZone, name, issues);
  return {
    airport: checked(squash(raw.airport), /^[A-Z]{3}$/, `${name} airport`, issues),
    localTime,
    timeZone,
    at: raw.at ?? at,
  };
}

type When = { localTime: string | null; at: string | null };

function when(raw: string | null, timeZone: string | null, name: string, issues: string[]): When {
  const value = clean(raw);
  if (!value) return { localTime: null, at: null };
  // A date with no time stays a date: we never invent a time.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value) && normalizeLocalTime(`${value}T00:00`)) {
    return { localTime: value, at: null };
  }
  const localTime = normalizeLocalTime(value);
  if (!localTime) {
    issues.push(`${name}: can't use "${value}"`);
    return { localTime: null, at: null };
  }
  return { localTime, at: timeZone && zonedTimeToInstant(localTime, timeZone).toISOString() };
}

function endsBeforeStart(
  start: When & { timeZone: string | null },
  end: When & { timeZone: string | null },
): boolean {
  if (start.at && end.at) return end.at < start.at;
  // Wall clocks in two zones can't be compared: a flight can land "before" it left.
  if (!start.localTime || !end.localTime || start.timeZone !== end.timeZone) return false;
  const precision = Math.min(start.localTime.length, end.localTime.length);
  return end.localTime.slice(0, precision) < start.localTime.slice(0, precision);
}

function zone(raw: string | null, name: string, issues: string[]): string | null {
  const value = clean(raw);
  if (!value || isTimeZone(value)) return value;
  issues.push(`${name}: can't use "${value}"`);
  return null;
}

function checked(value: string | null, pattern: RegExp, name: string, issues: string[]) {
  if (!value || pattern.test(value)) return value;
  issues.push(`${name}: can't use "${value}"`);
  return null;
}

function clean(value: string | null): string | null {
  return value?.trim() || null;
}

function squash(value: string | null): string | null {
  return value?.replace(/\s+/g, "").toUpperCase() || null;
}

function names(people: string[]): string[] {
  return [...new Set(people.map((name) => name.trim()).filter(Boolean))];
}

function details(pairs: Detail[]): Detail[] {
  return pairs
    .map(({ label, value }) => ({ label: label.trim(), value: value.trim() }))
    .filter(({ value }) => value);
}

/** What a booking cost is private, so a detail that repeats it is dropped. */
function sharedDetails(pairs: Detail[]): Detail[] {
  return details(pairs).filter((detail) => !isPriceDetail(detail));
}

/** "1312.40 GBP" → 131240 pence. */
function price(raw: string, issues: string[]): Price | null {
  const value = clean(raw)?.replace("£", "GBP ").replace("€", "EUR ").toUpperCase();
  if (!value) return null;
  const currency = /[A-Z]{3}/.exec(value)?.[0] ?? "";
  const amount = value.replace(currency, "").trim();
  const digits = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(amount)
    ? amount.replaceAll(",", "")
    : amount;
  const match = /^(\d{1,10})(?:\.(\d{1,3}))?$/.exec(digits);
  if (match && CURRENCIES.has(currency)) {
    const decimals = currencyDecimals(currency);
    const fraction = (match[2] ?? "").padEnd(decimals, "0");
    if (!Number(fraction.slice(decimals))) {
      return { minor: Number(match[1] + fraction.slice(0, decimals)), currency };
    }
  }
  // The value is private, so unlike the other issues this one doesn't repeat it.
  issues.push("price: can't use it");
  return null;
}

const CURRENCIES = new Set(Intl.supportedValuesOf("currency"));

/**
 * Hides references, prices, private values and ticket numbers in any text the group reads. One item's
 * code can turn up in another item's summary, so every item is searched for every item's secrets.
 */
function hideSecrets(items: TripItem[]): TripItem[] {
  const numbers = items.map(bookingNumbersIn);
  const kept = items.map((item, index) => keepNumbers(item, numbers[index]));
  const hide = hider({
    references: [
      ...items.map((item) => item.reference),
      ...numbers.flat().map(({ value }) => value),
    ],
    privateValues: kept.flatMap((item) =>
      item.category === "flight" ? [] : item.privateDetails.map(({ value }) => value),
    ),
    prices: items.map((item) => item.price),
  });

  return kept.map((item) => {
    const safe = hideInItem(item, hide);
    // Like a detail that repeats the price, one that's only a number goes without a word.
    const left = safe.details.length === item.details.length ? item.details : safe.details;
    return JSON.stringify(safe) === JSON.stringify({ ...item, details: left })
      ? safe
      : { ...safe, issues: [...safe.issues, "private value in shared text"] };
  });
}

/** Moves ticket numbers found in shared text to the private details. A flight has nowhere to keep them. */
function keepNumbers(item: TripItem, numbers: Detail[]): TripItem {
  if (item.category === "flight") return item;
  const known = new Set(
    [item.reference, ...item.privateDetails.map(({ value }) => value)].map(squash),
  );
  const added = numbers
    .filter(({ value }) => !known.has(squash(value)))
    // In one piece, or "4839 201 176" would later hide any 4839, as with a password's parts.
    .map(({ label, value }) => ({ label, value: value.replace(/\s+/g, "") }));
  return { ...item, privateDetails: [...item.privateDetails, ...added] };
}
