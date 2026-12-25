import {
  bookingNameKey,
  displayName,
  distinctPeople,
  maybeSamePerson,
  travellerNamed,
} from "./people";
import type { TripItemCategory } from "./schema";

// Who each plan is for. The names on a booking are often only whoever booked, so they settle it in a few
// clear cases and are a suggestion in the rest. What a person says always wins. The rules are in
// docs/product/trip-page.md. Relative imports: drizzle-kit loads this file.

export type Person = { id: string; name: string };

/** Everyone, whoever joins later included, or those travellers. Nobody means it hasn't been said. */
export type WhoIsOn = "everyone" | string[];

/** For a name that's someone who isn't on the trip's list. Not a traveller's id, which is a UUID. */
export const SOMEONE_ELSE = "someone-else";

export type BookingName = {
  /** As people write it: "Sam Smith". */
  name: string;
  /** A traveller's id, `SOMEONE_ELSE`, or null when we can't tell. */
  is: string | null;
  /** Someone on the trip said so. */
  isRemembered: boolean;
};

export type ItemWho = {
  on: WhoIsOn;
  /** Someone chose it. Otherwise it's from the names on the booking, and changes with them. */
  isChosen: boolean;
  names: BookingName[];
  /** Goes up each time someone chooses. 0 until then. */
  version: number;
};

/** What's known about names on this trip's bookings, besides who's going. */
export type KnownNames = {
  /** What people have said, by `bookingNameKey`. A null traveller is someone who isn't on the list. */
  said: { key: string; travellerId: string | null }[];
  /** Those taken off the trip. Their names are still known, so nobody is asked who they are. */
  gone: Person[];
};
export const NOTHING_KNOWN: KnownNames = { said: [], gone: [] };

export const isUnsaid = (on: WhoIsOn) => on.length === 0;
export const isOn = (on: WhoIsOn, id: string) => on === "everyone" || on.includes(id);

/** Whether two plans might have someone in common. One that isn't said could be anyone's. */
export const mayShareSomeone = (a: WhoIsOn, b: WhoIsOn) =>
  isUnsaid(a) || isUnsaid(b) || a === "everyone" || b === "everyone" || a.some((id) => isOn(b, id));

export const sameWho = (a: WhoIsOn, b: WhoIsOn) =>
  a === "everyone" || b === "everyone"
    ? a === b
    : a.length === b.length && a.every((id) => b.includes(id));

/** Only those still going, in the list's order. All of them is everyone. */
export function tidyWho(on: WhoIsOn, travellers: Person[]): WhoIsOn {
  if (on === "everyone") return on;
  const ids = travellers.filter(({ id }) => on.includes(id)).map(({ id }) => id);
  return ids.length > 0 && ids.length === travellers.length ? "everyone" : ids;
}

/** Ticks someone, or takes their tick off. "everyone" does that for all of them. */
export function toggleWho(on: WhoIsOn, one: string, travellers: Person[]): WhoIsOn {
  if (one === "everyone") return on === "everyone" ? [] : "everyone";
  const ids = on === "everyone" ? travellers.map(({ id }) => id) : on;
  return tidyWho(ids.includes(one) ? ids.filter((id) => id !== one) : [...ids, one], travellers);
}

/** Who a plan is for: what someone chose, or else what the names on its booking settle. */
export function whoOf(
  item: { category: TripItemCategory; people: string[] },
  choice: { on: WhoIsOn | null; version: number } | undefined,
  travellers: Person[],
  known: KnownNames,
): ItemWho {
  const names = matchNames(item.people, travellers, known);
  const chosen = choice?.on ?? null;
  return {
    on: chosen ? tidyWho(chosen, travellers) : fromNames(item.category, names, travellers),
    isChosen: chosen !== null,
    names,
    version: choice?.version ?? 0,
  };
}

/**
 * - As many people as are going, at least one of them known: everyone. James can then only be Jimmy.
 * - A name we can't place: not said, since those we do know may not be all of them.
 * - A flight names everyone on it, so those are the people.
 * - Anything else that names one person may only name whoever booked: not said. With two or more, those.
 */
function fromNames(
  category: TripItemCategory,
  names: BookingName[],
  travellers: Person[],
): WhoIsOn {
  const going = names.filter(({ is }) => is !== SOMEONE_ELSE);
  const ids = travellersNamed(names);
  if (ids.length === 0) return [];
  if (going.length === travellers.length) return "everyone";
  if (ids.length < going.length) return [];
  return category === "flight" || names.length > 1 ? tidyWho(ids, travellers) : [];
}

/** The travellers a booking is known to name. */
export const travellersNamed = (names: BookingName[]): string[] =>
  names.flatMap(({ is }) => (is && is !== SOMEONE_ELSE ? [is] : []));

function matchNames(people: string[], travellers: Person[], known: KnownNames): BookingName[] {
  const names = distinctPeople(people).map((written): BookingName => {
    const name = displayName(written);
    const said = whatWasSaid(written, known);
    if (said !== undefined) {
      // Someone since taken off the trip counts as not on the list.
      const isGoing = travellers.some(({ id }) => id === said);
      return { name, is: isGoing ? said : SOMEONE_ELSE, isRemembered: true };
    }
    const is =
      findNamed(written, travellers) ?? (findNamed(written, known.gone) ? SOMEONE_ELSE : null);
    return { name, is, isRemembered: false };
  });
  // Two Sams on a booking and one on the list: either could be the one we know.
  return names.map((one) => {
    const isShared =
      one.is !== null &&
      one.is !== SOMEONE_ELSE &&
      !one.isRemembered &&
      names.some((other) => other !== one && other.is === one.is);
    return isShared ? { ...one, is: null } : one;
  });
}

function findNamed(written: string, people: Person[]): string | undefined {
  const name = travellerNamed(
    written,
    people.map((person) => person.name),
  );
  return people.find((person) => person.name === name)?.id;
}

/** Undefined when nobody has said. A bare "James" is taken for the one James they have. */
function whatWasSaid(written: string, { said }: KnownNames): string | null | undefined {
  const key = bookingNameKey(written);
  const exact = said.find((one) => one.key === key);
  if (exact) return exact.travellerId;
  const [first] = key.split(" ");
  const similar = said.filter(
    (one) => one.key.split(" ")[0] === first && first.length > 1 && maybeSamePerson(one.key, key),
  );
  const answers = new Set(similar.map(({ travellerId }) => travellerId));
  return answers.size === 1 ? [...answers][0] : undefined;
}

/** Nobody has chosen, and the booking doesn't settle it. */
const isOpen = ({ on, isChosen }: ItemWho) => isUnsaid(on) && !isChosen;

/**
 * Who's on several bookings that are one thing, like a flight that friends booked separately. While any of
 * them is open, so is the whole: the ones we know may not be all.
 */
export function whoTogether(bookings: ItemWho[], travellers: Person[]): WhoIsOn {
  if (bookings.some(({ on }) => on === "everyone")) return "everyone";
  if (bookings.some(isOpen)) return [];
  return tidyWho(
    bookings.flatMap(({ on }) => on),
    travellers,
  );
}

/**
 * What to store on each booking so that together they're for `wanted`. Each keeps its own people, anyone taken
 * off comes off all of them, and anyone added goes on the first that hasn't been said, or else the first.
 * Bookings that stay as they are aren't in the answer, unless there's only one.
 */
export function shareOut(
  bookings: { id: string; who: ItemWho }[],
  wanted: WhoIsOn,
  travellers: Person[],
): { id: string; on: WhoIsOn }[] {
  const target = bookings.find(({ who }) => isOpen(who)) ?? bookings[0];
  if (bookings.length === 1) return [{ id: target.id, on: wanted }];

  const everyId = travellers.map(({ id }) => id);
  const idsOf = (on: WhoIsOn) => (on === "everyone" ? everyId : on);
  const together = whoTogether(
    bookings.map(({ who }) => who),
    travellers,
  );
  if (!bookings.some(({ who }) => isOpen(who)) && sameWho(together, wanted)) return [];

  const kept = bookings.map(({ who }) => idsOf(who.on).filter((id) => isOn(wanted, id)));
  const added = idsOf(wanted).filter((id) => !kept.flat().includes(id));
  return bookings.flatMap(({ id, who }, index): { id: string; on: WhoIsOn }[] => {
    const isTarget = id === target.id;
    if (isTarget && wanted === "everyone") return [{ id, on: wanted }];
    const on = isTarget ? [...kept[index], ...added] : kept[index];
    return isOpen(who) || !sameWho(on, idsOf(who.on)) ? [{ id, on }] : [];
  });
}
