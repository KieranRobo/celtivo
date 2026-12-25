import type { SharedTripItem } from "@/features/trip-items/schema";

// What a plan is, beyond its category, from the words on it. A miss only costs a plainer wording.

type Named = Pick<SharedTripItem, "category" | "kind" | "title">;

const HIRE = /\b(hire|rental|rent|rented)\b/i;
const VEHICLE = /\b(car|van|campervan|motorhome|bikes?|scooters?)\b/i;
/** Someone else drives. */
const RIDE = /\b(coach|bus|minibus|shuttle|train|tram|ferry|taxi|transfer)\b/i;
/** Hired, but nobody picks one up or takes it back. */
const PLACE = /\b(villa|apartment|flat|house|chalet|cabin|room|venue|hall|studio)\b/i;

/** Something the group picks up and takes back: a car, skis, bikes. Often filed as an activity. */
export function isHire({ category, kind, title }: Named): boolean {
  if (category === "flight" || category === "stay") return false;
  if (category === "transport" && VEHICLE.test(kind) && !RIDE.test(kind)) return true;
  return HIRE.test(`${kind} ${title}`) && !PLACE.test(kind);
}

/** Something that takes people from one place to another. */
export const isJourney = (item: Named) =>
  item.category === "flight" || (item.category === "transport" && !isHire(item));

export const isParty = ({ kind, title }: Named) =>
  /\b(party|parties|nye|new year['’]?s?|nightclub|club night)\b/i.test(`${kind} ${title}`);

/** "the coach", for "1 h 35 min until the coach". */
export function shortName({ category, kind, title }: Named): string {
  if (category === "flight") return "the flight";
  const ride = category === "transport" && (RIDE.exec(kind) ?? RIDE.exec(title))?.[0];
  return ride ? `the ${ride.toLowerCase()}` : "the next plan";
}
