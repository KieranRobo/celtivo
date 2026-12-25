import { and, eq, sql } from "drizzle-orm";

import { db, type Transaction } from "@/db";
import { travellers, tripBookingNames, tripItemWho } from "@/db/schema";
import { bookingNameKey } from "@/features/trip-items/people";
import {
  SOMEONE_ELSE,
  tidyWho,
  type KnownNames,
  type Person,
  type WhoIsOn,
} from "@/features/trip-items/who";

// Reads and writes what people have said about who's on what. The rules are in features/trip-items/who.ts.

type Db = Transaction | typeof db;

export type StoredChoice = { on: WhoIsOn | null; version: number };
export type WhoFacts = {
  /** By item id. */
  choices: Map<string, StoredChoice>;
  travellers: Person[];
  known: KnownNames;
};

/** Everything `whoOf` needs, for one trip. */
export async function readWhoFacts(tx: Db, tripId: string): Promise<WhoFacts> {
  // One after another: a transaction has one connection.
  const choices = await tx.select().from(tripItemWho).where(eq(tripItemWho.tripId, tripId));
  const { going, known } = await readNames(tx, tripId);
  return {
    choices: new Map(
      choices.map(({ itemId, choice, version }) => [itemId, { on: choice, version }]),
    ),
    travellers: going,
    known,
  };
}

async function readNames(tx: Db, tripId: string) {
  const people = await tx
    .select({ id: travellers.id, name: travellers.name, removedAt: travellers.removedAt })
    .from(travellers)
    .where(eq(travellers.tripId, tripId))
    // The order of the trip's list.
    .orderBy(sql`lower(${travellers.name})`, travellers.id);
  const said = await tx
    .select({ key: tripBookingNames.nameKey, travellerId: tripBookingNames.travellerId })
    .from(tripBookingNames)
    .where(eq(tripBookingNames.tripId, tripId));
  const listed = (isGoing: boolean) =>
    people
      .filter(({ removedAt }) => (removedAt === null) === isGoing)
      .map(({ id, name }) => ({ id, name }));
  return { going: listed(true), known: { said, gone: listed(false) } satisfies KnownNames };
}

/** What's known about names on the trip's bookings. */
export const listKnownNames = async (tripId: string): Promise<KnownNames> =>
  (await readNames(db, tripId)).known;

/** Null goes back to the names on the booking. Lock the trip first. */
export async function saveChoice(
  tx: Transaction,
  tripId: string,
  itemId: string,
  on: WhoIsOn | null,
) {
  await tx
    .insert(tripItemWho)
    .values({ itemId, tripId, choice: on })
    .onConflictDoUpdate({
      target: tripItemWho.itemId,
      set: { choice: on, version: sql`${tripItemWho.version} + 1` },
    });
}

/** Remembers whose name it is, or with null forgets it. */
export async function saveName(tx: Transaction, tripId: string, name: string, is: string | null) {
  const nameKey = bookingNameKey(name);
  if (!nameKey) return;
  if (is === null) {
    await tx
      .delete(tripBookingNames)
      .where(and(eq(tripBookingNames.tripId, tripId), eq(tripBookingNames.nameKey, nameKey)));
    return;
  }
  const travellerId = is === SOMEONE_ELSE ? null : is;
  await tx
    .insert(tripBookingNames)
    .values({ tripId, nameKey, travellerId })
    .onConflictDoUpdate({
      target: [tripBookingNames.tripId, tripBookingNames.nameKey],
      set: { travellerId },
    });
}

/**
 * A choice as it's to be stored, or null when it names someone who isn't going. Someone taken off since the
 * page was opened is the likely cause, and dropping them quietly could leave nobody.
 */
export function checkChoice(on: WhoIsOn, going: Person[]): WhoIsOn | null {
  if (on !== "everyone" && !on.every((id) => going.some((one) => one.id === id))) return null;
  return tidyWho(on, going);
}
