import type { ItemWho } from "./who";

// The vocabulary of a trip item, shared by the database, the extractor and the dashboard. The
// design is in docs/product/trip-page.md.

/** Everything that isn't a flight, which has legs and a shape of its own. */
export const generalItemCategories = ["stay", "transport", "food", "activity", "other"] as const;
export const tripItemCategories = ["flight", ...generalItemCategories] as const;
export type TripItemCategory = (typeof tripItemCategories)[number];

/**
 * Items from an email are "pending_review" until someone in the group can confirm them (phase 3).
 * Those from an upload were confirmed by the uploader.
 */
export const tripItemStatusValues = ["pending_review", "confirmed", "cancelled"] as const;
export type TripItemStatus = (typeof tripItemStatusValues)[number];

/** How an item was read. */
export const extractionPathValues = ["schema_org", "ai"] as const;
export type ExtractionPath = (typeof extractionPathValues)[number];

/**
 * An issue for something forwarded again after it was deleted. It's added, since someone sent it, but
 * marked, since someone else took it off.
 */
export const DELETED_BEFORE = "matches something deleted from the trip";

/** An issue that can't be right as it stands. It has to be changed, not just looked at. */
export const isContradiction = (issue: string) => /before it/.test(issue);

export type Detail = { label: string; value: string };

/** What an item said when it was read, to know it again when its email is read again after an edit. */
export type ReadAs = { category: TripItemCategory; title: string; starts: string[] };

/** Money as integer minor units (pence, cents) with its ISO currency. */
export type Price = { minor: number; currency: string };

export type LegEnd = {
  /** IATA code, e.g. "LHR". */
  airport: string | null;
  /** As printed: "2027-02-06T07:15", or "2027-02-06" when no time was given. */
  localTime: string | null;
  /** IANA zone, e.g. "Europe/London". */
  timeZone: string | null;
  /** The instant, for sorting; null without both a time and a zone. */
  at: string | null;
};

export type FlightLeg = {
  airline: string | null;
  flightNumber: string | null;
  departure: LegEnd;
  arrival: LegEnd;
};

/**
 * An item as the trip dashboard shows it to the whole group. References, private details and
 * prices are deliberately not here, so a component can't show them by mistake.
 */
export type SharedTripItem = {
  id: string;
  category: TripItemCategory;
  kind: string;
  title: string;
  summary: string | null;
  provider: string | null;
  /** Where it is, or where a journey starts. With no `endLocation`, a journey's may name either end or both. */
  location: string | null;
  /** Where a journey ends, when that's known separately. Null for everything else, and flights have legs. */
  endLocation: string | null;
  /** As printed, like `LegEnd.localTime`. */
  startsLocal: string | null;
  endsLocal: string | null;
  timeZone: string | null;
  /** Only when it ends in another zone, like a ferry to Morocco. */
  endTimeZone: string | null;
  startsAt: string | null;
  /** The names on the booking, as written. Often only whoever booked, so `who` says who it's for. */
  people: string[];
  who: ItemWho;
  /** The traveller who uploaded or forwarded it, if known. They needn't be one of `people`. */
  addedBy: string | null;
  details: Detail[];
  /** Only flights have legs. */
  legs: FlightLeg[];
  /** Goes up with every change, to tell when someone acts on what's no longer there. */
  version: number;
  /** Our checks found something wrong, or it may be a duplicate. */
  needsCheck: boolean;
  /** Set when it may be a duplicate: says why, in words the group can read. */
  duplicateNote: string | null;
  /** The item that note is about. */
  duplicate: ItemVersion | null;
  /** What our checks found, in words the group can read. */
  issues: string[];
  /** One of those can't be right, so saying it is won't do. */
  mustFix: boolean;
};

export type ItemVersion = { id: string; version: number };

/** An item already on the trip that an uploaded one may repeat, as it's offered to the uploader. */
export type TripItemMatch = { id: string; title: string; startsLocal: string | null };
