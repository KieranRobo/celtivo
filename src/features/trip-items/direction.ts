import { isJourney } from "@/features/trip-board/kinds";

import type { TripItemCategory } from "./schema";

// Whether two journeys go the same way or back again. A return trip often shares its reference with the
// way out, and so does a booking that was moved to another day. Only the first is fine to have twice.

/** What an item says about where it goes. */
export type Travelled = {
  category: TripItemCategory;
  kind: string;
  title: string;
  location: string | null;
  endLocation: string | null;
  /** From and to for each leg of a flight, as IATA codes. */
  airports: [string | null, string | null][];
};

export type Direction = "same" | "opposite" | "unclear";

/** The fields come first. A title is only read where they don't settle it. */
export function directionBetween(a: Travelled, b: Travelled): Direction {
  if (a.category !== b.category || !isJourney(a) || !isJourney(b)) return "unclear";
  if (a.category === "flight") return betweenFlights(a, b);
  const byFields = betweenRoutes(fieldRoute(a) ?? titleRoute(a), fieldRoute(b) ?? titleRoute(b));
  return byFields === "unclear" ? betweenRoutes(titleRoute(a), titleRoute(b)) : byFields;
}

/** From the first airport to the last. A booking that holds both ways goes neither. */
function betweenFlights(a: Travelled, b: Travelled): Direction {
  const [[from, to], [otherFrom, otherTo]] = [a, b].map(({ airports }) => [
    airports.at(0)?.[0],
    airports.at(-1)?.[1],
  ]);
  if (!from || !to || !otherFrom || !otherTo || from === to || otherFrom === otherTo) {
    return "unclear";
  }
  if (from === otherFrom && to === otherTo) return "same";
  return from === otherTo && to === otherFrom ? "opposite" : "unclear";
}

/** The words of each part of a place: "Pas de la Casa, main square" has two parts. */
type Place = Set<string>[];
type Route = { from: Place; to: Place };

function betweenRoutes(a: Route | null, b: Route | null): Direction {
  if (!a || !b || isAlike(a.from, a.to) || isAlike(b.from, b.to)) return "unclear";
  const isBack = isAlike(a.from, b.to) && isAlike(a.to, b.from);
  // Going to the same place is never a return, whatever else matches.
  const isSameEnd = isAlike(a.to, b.to);
  if (isBack && !isSameEnd) return "opposite";
  return !isBack && isSameEnd && isAlike(a.from, b.from) ? "same" : "unclear";
}

/** All the words of one part are in the other place: "Barcelona airport" and "Falsobus, Barcelona Airport T1". */
function isAlike(a: Place, b: Place): boolean {
  const isIn = (part: Set<string>, place: Place) =>
    [...part].every((word) => place.some((words) => words.has(word)));
  return a.some((part) => isIn(part, b)) || b.some((part) => isIn(part, a));
}

const fieldRoute = ({ location, endLocation }: Travelled) =>
  location && endLocation ? routeOf(location, endLocation) : null;

/** "Coach from A to B", "Company, A to B", "Coach to B from A" or "A → B". Anything less plain is null. */
function titleRoute({ title }: Travelled): Route | null {
  const ends = title.replace(/→|->|=>/g, " to ").split(/\bto\b/i);
  if (ends.length !== 2) return null;
  const [[before, start], [end, startAfter]] = ends.map((text) => text.split(/\bfrom\b/i));
  if (start !== undefined && startAfter !== undefined) return null;
  return routeOf(start ?? startAfter ?? before, end);
}

function routeOf(from: string, to: string): Route | null {
  const route = { from: placeOf(from), to: placeOf(to) };
  return route.from.length > 0 && route.to.length > 0 ? route : null;
}

const placeOf = (text: string): Place =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\bvia\b[^,]*/, "")
    .split(/[,;:()|·/]|\s[-–—]\s/)
    .map(
      (part) =>
        new Set(
          (part.match(/[\p{L}\p{N}]+/gu) ?? [])
            .map((word) => (AIRPORT.test(word) ? "airport" : word))
            .filter((word) => !IGNORED.has(word) && !/^t?\d+[a-z]?$/.test(word)),
        ),
    )
    .filter((words) => words.size > 0);

const AIRPORT = /^(aeroport|aeropuerto|aeroporto|flughafen)$/;
/** Words that say how or which way, not where, and the small ones in names. */
const IGNORED = new Set(
  (
    "coach bus minibus shuttle train tram ferry taxi transfer transfers ride journey trip ticket tickets " +
    "return outbound inbound outward back way terminal stop stops bay bays " +
    "the a an of and de del d la las el els les los le l"
  ).split(" "),
);
