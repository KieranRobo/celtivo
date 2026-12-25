import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { db, type Transaction } from "@/db";
import { tripItemPeople, tripItems, trips } from "@/db/schema";
import { lockTrip } from "@/features/ai-usage/repository";
import { isOnTrip } from "@/features/travellers/repository";
import { bookingNameKey } from "@/features/trip-items/people";
import {
  sameWho,
  shareOut,
  SOMEONE_ELSE,
  whoOf,
  whoTogether,
  type ItemWho,
} from "@/features/trip-items/who";
import { isUuid } from "@/features/uploads/input";
import { log, tagLog } from "@/lib/log";

import type { UndoOutcome, WhoChange, WhoOutcome, WhoRefusal, WhoUndo } from "./schema";
import { checkChoice, readWhoFacts, saveChoice, saveName } from "./store";

/** Says who a plan is for, for someone on the trip. */
export async function setWho(
  slug: string,
  travellerId: string,
  change: WhoChange,
): Promise<WhoOutcome> {
  const result = await asTraveller(slug, travellerId, (tx, tripId) =>
    changeWho(tx, tripId, change),
  );
  if (result.outcome === "saved") {
    const { bookings, names } = result.undo;
    log.info("who.changed", {
      items: bookings.map(({ id }) => id),
      people: change.on === "everyone" ? change.on : change.on.length,
      names: names.length,
    });
  }
  return result;
}

/** Puts back what a change replaced, unless someone has changed it since. */
export async function undoWho(
  slug: string,
  travellerId: string,
  undo: WhoUndo,
): Promise<UndoOutcome> {
  const result = await asTraveller(slug, travellerId, async (tx, tripId): Promise<UndoOutcome> => {
    const { travellers, known } = await readWhoFacts(tx, tripId);
    const everyone = [...travellers, ...known.gone];
    const isKnown = (id: string) => everyone.some((one) => one.id === id);
    const isOurs = ({ is }: WhoUndo["names"][number]) =>
      is === null || is === SOMEONE_ELSE || isKnown(is);
    const found = await findBookings(tx, tripId, undo.bookings);
    if (found === "not-found") return { outcome: found };
    if (!undo.names.every(isOurs)) return { outcome: "invalid" };
    // What's put back may include someone since taken off, who is left out when it's read.
    if (undo.bookings.some(({ on }) => Array.isArray(on) && !on.every(isKnown))) {
      return { outcome: "invalid" };
    }
    if (found.some(({ who, seen }) => who.version !== seen)) return { outcome: "changed" };
    for (const { name, is } of undo.names) await saveName(tx, tripId, name, is);
    for (const { id, on } of undo.bookings) await saveChoice(tx, tripId, id, on);
    return { outcome: "undone" };
  });
  if (result.outcome === "undone") {
    log.info("who.undone", { items: undo.bookings.map(({ id }) => id) });
  }
  return result;
}

/**
 * Says who a plan is for, and whose the names on it are. Bookings shown as one card are changed as one. Lock
 * the trip first. It takes a transaction so that other ways of changing a trip can use it, such as chat.
 */
export async function changeWho(
  tx: Transaction,
  tripId: string,
  { bookings, on, names }: WhoChange,
): Promise<WhoOutcome> {
  const { travellers, choices, known } = await readWhoFacts(tx, tripId);
  const before = await findBookings(tx, tripId, bookings);
  if (before === "not-found") return { outcome: before };

  const wanted = checkChoice(on, travellers);
  const isGoing = (id: string) => travellers.some((one) => one.id === id);
  if (!wanted || !names.every(({ is }) => is === SOMEONE_ELSE || isGoing(is))) {
    return { outcome: "not-going" };
  }
  // Only names that are on these bookings, or anything at all could be remembered.
  const written = new Set(
    before.flatMap(({ who }) => who.names.map(({ name }) => bookingNameKey(name))),
  );
  if (!names.every(({ name }) => written.has(bookingNameKey(name)))) return { outcome: "invalid" };

  const current = whoTogether(
    before.map(({ who }) => who),
    travellers,
  );
  // If it says that already, it may be this same change, sent again after its answer got lost.
  const isLate = before.some(({ who, seen }) => who.version !== seen) && !sameWho(current, wanted);
  if (isLate) return { outcome: "changed", latest: before.map(({ id, who }) => ({ id, who })) };

  const forgotten = names.map(({ name }) => {
    const said = known.said.find(({ key }) => key === bookingNameKey(name));
    return { name, is: said ? (said.travellerId ?? SOMEONE_ELSE) : null };
  });
  for (const { name, is } of names) await saveName(tx, tripId, name, is);

  // Shared out by who's on each now that the names are known.
  const now = await findBookings(tx, tripId, bookings);
  if (now === "not-found") return { outcome: now };
  const shares = shareOut(now, wanted, travellers);
  for (const share of shares) await saveChoice(tx, tripId, share.id, share.on);
  return {
    outcome: "saved",
    undo: {
      bookings: shares.map(({ id }) => {
        const old = choices.get(id);
        return { id, version: (old?.version ?? 0) + 1, on: old?.on ?? null };
      }),
      names: forgotten,
    },
  };
}

type Booking = { id: string; who: ItemWho; /** The version the person saw. */ seen: number };

/** The bookings as they are, in the order given. All have to be on the trip, and not deleted. */
async function findBookings(
  tx: Transaction,
  tripId: string,
  wanted: { id: string; version: number }[],
): Promise<Booking[] | "not-found"> {
  const ids = wanted.map(({ id }) => id);
  if (!ids.every(isUuid) || new Set(ids).size !== ids.length) return "not-found";
  if (ids.length === 0) return [];
  const rows = await tx
    .select({ id: tripItems.id, category: tripItems.category })
    .from(tripItems)
    .where(
      and(eq(tripItems.tripId, tripId), inArray(tripItems.id, ids), isNull(tripItems.deletedAt)),
    );
  if (rows.length !== ids.length) return "not-found";
  const people = await tx
    .select({ itemId: tripItemPeople.itemId, name: tripItemPeople.nameAsWritten })
    .from(tripItemPeople)
    .where(inArray(tripItemPeople.itemId, ids))
    .orderBy(asc(tripItemPeople.position));
  const { choices, travellers, known } = await readWhoFacts(tx, tripId);
  return wanted.map(({ id, version }) => {
    const { category } = rows.find((row) => row.id === id)!;
    const names = people.filter(({ itemId }) => itemId === id).map(({ name }) => name);
    const who = whoOf({ category, people: names }, choices.get(id), travellers, known);
    return { id, who, seen: version };
  });
}

/** Runs a change with the trip locked, for someone on its list of travellers. */
async function asTraveller<T>(
  slug: string,
  travellerId: string,
  run: (tx: Transaction, tripId: string) => Promise<T>,
): Promise<T | WhoRefusal> {
  return db.transaction(async (tx) => {
    const trip = await tx.query.trips.findFirst({
      columns: { id: true },
      where: eq(trips.slug, slug),
    });
    if (!trip) return { outcome: "not-found" };
    tagLog({ trip: trip.id });
    await lockTrip(tx, trip.id);
    if (!isUuid(travellerId) || !(await isOnTrip(tx, trip.id, travellerId))) {
      return { outcome: "no-traveller" };
    }
    tagLog({ traveller: travellerId });
    return run(tx, trip.id);
  });
}
