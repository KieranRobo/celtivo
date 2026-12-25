import { and, count, eq, isNotNull, isNull, sql } from "drizzle-orm";

import { db, type Transaction } from "@/db";
import { travellers, trips } from "@/db/schema";
import { lockTrip } from "@/features/ai-usage/repository";
import { inboundAddress, inboundToken } from "@/features/inbound/address";
import { log, tagLog } from "@/lib/log";

import { MAX_TRAVELLERS, type Traveller, type TravellerRefusal } from "./schema";

type Row = typeof travellers.$inferSelect;
type TripRef = { id: string; name: string };

const isGoing = isNull(travellers.removedAt);

const toTraveller = (trip: TripRef, { id, name, inboundToken }: Row): Traveller => ({
  id,
  name,
  inboundAddress: inboundAddress(trip.name, inboundToken, name),
});

/** Everyone on the trip, by name. */
export async function listTravellers(trip: TripRef): Promise<Traveller[]> {
  const rows = await db.query.travellers.findMany({
    where: and(eq(travellers.tripId, trip.id), isGoing),
    orderBy: [sql`lower(${travellers.name})`, travellers.id],
  });
  return rows.map((row) => toTraveller(trip, row));
}

/** Saves a new trip's travellers, and returns them in the order given. */
export async function insertTravellers(
  tx: Transaction,
  trip: TripRef,
  names: string[],
): Promise<Traveller[]> {
  const rows = await tx
    .insert(travellers)
    .values(names.map((name) => ({ tripId: trip.id, name, inboundToken: inboundToken() })))
    .returning();
  return names.map((name) =>
    toTraveller(
      trip,
      rows.find((row) => row.name === name)!,
    ),
  );
}

/** Whether this is someone on the trip, and not on another one or since removed. */
export async function isOnTrip(tx: Transaction, tripId: string, id: string): Promise<boolean> {
  const row = await tx.query.travellers.findFirst({
    columns: { id: true },
    where: and(eq(travellers.id, id), eq(travellers.tripId, tripId), isGoing),
  });
  return row !== undefined;
}

/**
 * Adds someone to the trip. A name that was removed comes back as the same person, so undoing a
 * mistake also restores their address and what they added.
 */
export async function addTraveller(
  slug: string,
  name: string,
): Promise<Traveller | TravellerRefusal> {
  let isBack = false;
  const result = await changeList(slug, async (tx, trip) => {
    if (await isTaken(tx, trip.id, name)) return "name-taken";
    const [{ going }] = await tx
      .select({ going: count() })
      .from(travellers)
      .where(and(eq(travellers.tripId, trip.id), isGoing));
    if (going >= MAX_TRAVELLERS) return "full";

    const removed = await tx.query.travellers.findFirst({
      columns: { id: true },
      where: and(eq(travellers.tripId, trip.id), hasName(name), isNotNull(travellers.removedAt)),
    });
    isBack = removed !== undefined;
    const [row] = removed
      ? await tx
          .update(travellers)
          .set({ name, removedAt: null })
          .where(eq(travellers.id, removed.id))
          .returning()
      : await tx
          .insert(travellers)
          .values({ tripId: trip.id, name, inboundToken: inboundToken() })
          .returning();
    return toTraveller(trip, row);
  });
  if (typeof result !== "string") {
    log.info("traveller.added", { traveller: result.id, back_again: isBack });
  }
  return result;
}

/** Their address changes to match, but mail to the old one still reaches them. */
export async function renameTraveller(
  slug: string,
  id: string,
  name: string,
): Promise<Traveller | TravellerRefusal> {
  const result = await changeList(slug, async (tx, trip) => {
    if (await isTaken(tx, trip.id, name, id)) return "name-taken";
    const [row] = await tx
      .update(travellers)
      .set({ name })
      .where(and(eq(travellers.id, id), eq(travellers.tripId, trip.id), isGoing))
      .returning();
    return row ? toTraveller(trip, row) : "not-found";
  });
  if (typeof result !== "string") log.info("traveller.renamed", { traveller: id });
  return result;
}

/** Takes someone off the list. The row stays, so what they added keeps their name. */
export async function removeTraveller(
  slug: string,
  id: string,
): Promise<"removed" | TravellerRefusal> {
  const result = await changeList(slug, async (tx, trip) => {
    const [row] = await tx
      .update(travellers)
      .set({ removedAt: sql`now()` })
      .where(and(eq(travellers.id, id), eq(travellers.tripId, trip.id), isGoing))
      .returning({ id: travellers.id });
    return row ? "removed" : "not-found";
  });
  if (result === "removed") log.info("traveller.removed", { traveller: id });
  return result;
}

const hasName = (name: string) => sql`lower(${travellers.name}) = lower(${name})`;

async function isTaken(tx: Transaction, tripId: string, name: string, exceptId?: string) {
  const row = await tx.query.travellers.findFirst({
    columns: { id: true },
    where: and(eq(travellers.tripId, tripId), hasName(name), isGoing),
  });
  return row !== undefined && row.id !== exceptId;
}

/** Runs a change with the trip locked, so two people adding "Sam" at once can't both succeed. */
async function changeList<T>(
  slug: string,
  change: (tx: Transaction, trip: TripRef) => Promise<T>,
): Promise<T | "not-found"> {
  return db.transaction(async (tx) => {
    const trip = await tx.query.trips.findFirst({
      columns: { id: true, name: true },
      where: eq(trips.slug, slug),
    });
    if (!trip) return "not-found";
    tagLog({ trip: trip.id });
    await lockTrip(tx, trip.id);
    return change(tx, trip);
  });
}
