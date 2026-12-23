import { isTimeZone, normalizeLocalTime, zonedTimeToInstant } from "../time";
import type {
  Detail,
  FlightItem,
  FlightLeg,
  GeneralItem,
  LegEnd,
  RawFlight,
  RawItem,
  RawLegEnd,
  TripItem,
} from "./schema";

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
    details: details(raw.details),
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
    startsLocal: starts.localTime,
    endsLocal: ends.localTime,
    timeZone,
    endTimeZone: endZone === timeZone ? null : endZone,
    startsAt: starts.at,
    endsAt: ends.at,
    people: names(raw.people),
    details: details(raw.details),
    privateDetails: details(raw.privateDetails),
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

/**
 * Hides references and private values in any text the group reads. The prompt forbids putting
 * them there, but Haiku still slips now and then. One item's code can turn up in another item's
 * summary, so every item is searched for every item's secrets.
 */
function hideSecrets(items: TripItem[]): TripItem[] {
  const secrets = [...new Set(items.flatMap(secretsOf))].sort((a, b) => b.length - a.length);
  if (secrets.length === 0) return items;
  // Whole words only, so a four-digit code doesn't blank out part of a phone number.
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${secrets.map((secret) => secret.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`,
    "giu",
  );

  return items.map((item) => {
    let found = false;
    const hide = (text: string) =>
      text.replace(pattern, () => {
        found = true;
        return "[hidden]";
      });
    const shared = {
      details: item.details.map(({ label, value }) => ({ label: hide(label), value: hide(value) })),
    };
    const safe: TripItem =
      item.category === "flight"
        ? { ...item, ...shared }
        : {
            ...item,
            ...shared,
            title: hide(item.title),
            summary: hide(item.summary),
            location: item.location && hide(item.location),
          };
    return found ? { ...safe, issues: [...safe.issues, "private value in shared text"] } : safe;
  });
}

function secretsOf(item: TripItem): string[] {
  const values = [
    item.reference ?? "",
    ...(item.category === "flight" ? [] : item.privateDetails.map(({ value }) => value)),
  ];
  return values
    .flatMap((value) => {
      // "CasaAzul / sardinas2027" holds a network name and a password: hide each on its own.
      const fragments = value
        .split(/[\s/,:;]+/)
        .filter((fragment) => !/^(?:19|20)\d{2}(?:-\d{2}-\d{2}.*)?$/.test(fragment));
      return [value, ...fragments];
    })
    .filter((secret) => secret.length >= 4 && /\d/.test(secret));
}
