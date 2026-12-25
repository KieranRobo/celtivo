import { asc, eq, inArray, sql } from "drizzle-orm";

import { db, type Transaction } from "@/db";
import {
  flightSegments,
  inboundEmails,
  travellers,
  tripItemPeople,
  tripItems,
  tripUploads,
} from "@/db/schema";
import { lockTrip } from "@/features/ai-usage/repository";
import type { TripItem } from "@/features/extraction/items/schema";

import { alreadyOnTrip, duplicateNote, likelyMatches, type Matchable } from "./duplicates";
import type { FlightLeg, SharedTripItem, TripItemMatch } from "./schema";
import { bookingNumbersIn, hideInItem, hider, type Secrets } from "./secrets";

/** What was saved, for the log. That has to wait until the transaction commits. */
export type AddedItem = { id: string; item: TripItem };

/**
 * Saves what an email yielded in place of anything it yielded before, leaving out items the
 * trip already has from elsewhere. Items added from an upload are never touched.
 */
export async function replaceEmailItems(
  tx: Transaction,
  { tripId, emailId }: { tripId: string; emailId: string },
  items: TripItem[],
): Promise<{ added: AddedItem[]; matched: AddedItem[]; replaced: number }> {
  // One email at a time per trip, or two copies of a confirmation could both find no match.
  await lockTrip(tx, tripId);
  const onTrip = await itemsOnTrip(tx, tripId);
  await tx.delete(tripItems).where(eq(tripItems.sourceEmailId, emailId));

  // Someone may have uploaded a match for this email's item and said it was a different one. Reading
  // the email again must not take that upload for its item, which would then vanish.
  const own = onTrip.filter((item) => item.sourceEmailId === emailId);
  const uploaded = onTrip.filter((item) => item.sourceUploadId !== null);
  const keptApart = new Set(
    [...alreadyOnTrip(uploaded, own).keys()].map((index) => uploaded[index].id),
  );

  const others = onTrip.filter((item) => item.sourceEmailId !== emailId && !keptApart.has(item.id));
  const matches = alreadyOnTrip(items.map(matchable), others);
  const added: AddedItem[] = [];
  const matched: AddedItem[] = [];
  for (const [index, item] of items.entries()) {
    const match = matches.get(index);
    if (match !== undefined) matched.push({ id: others[match].id, item });
    else added.push({ id: await insertItem(tx, tripId, { sourceEmailId: emailId }, item), item });
  }
  return { added, matched, replaced: own.length };
}

/** Adds what an uploader confirmed. They've checked it, so nothing is left to flag. */
export async function addUploadItems(
  tx: Transaction,
  { tripId, uploadId }: { tripId: string; uploadId: string },
  items: TripItem[],
): Promise<AddedItem[]> {
  const added: AddedItem[] = [];
  for (const item of items) {
    const source = { sourceUploadId: uploadId, status: "confirmed" as const };
    const checked = { ...item, issues: [] };
    added.push({ id: await insertItem(tx, tripId, source, checked), item: checked });
  }
  return added;
}

/**
 * For each item read from an upload, those on the trip it may repeat. Only what the timeline shows
 * anyway: never the other item's reference or private details.
 */
export async function matchesOnTrip(
  tx: Transaction | typeof db,
  tripId: string,
  items: TripItem[],
): Promise<TripItemMatch[][]> {
  const onTrip = await itemsOnTrip(tx, tripId);
  const hide = hider(await listTripSecrets(tripId, tx));
  return items.map((item) =>
    likelyMatches(matchable(item), onTrip).map((index) => {
      const { id, title, starts } = onTrip[index];
      return { id, title: hide(title), startsLocal: starts.at(0) ?? null };
    }),
  );
}

async function itemsOnTrip(tx: Transaction | typeof db, tripId: string) {
  const rows = await tx
    .select({
      id: tripItems.id,
      category: tripItems.category,
      reference: tripItems.reference,
      title: tripItems.title,
      startsLocal: tripItems.startsLocal,
      sourceEmailId: tripItems.sourceEmailId,
      sourceUploadId: tripItems.sourceUploadId,
    })
    .from(tripItems)
    .where(eq(tripItems.tripId, tripId))
    .orderBy(asc(tripItems.createdAt), asc(tripItems.id));
  const legs = await tx
    .select({ itemId: flightSegments.itemId, startsLocal: flightSegments.departureLocal })
    .from(flightSegments)
    .innerJoin(tripItems, eq(tripItems.id, flightSegments.itemId))
    .where(eq(tripItems.tripId, tripId))
    .orderBy(asc(flightSegments.position));
  return rows.map((row) => ({
    ...row,
    starts: startsOf(
      row.startsLocal,
      legs.filter((leg) => leg.itemId === row.id).map((leg) => leg.startsLocal),
    ),
  }));
}

function matchable(item: TripItem): Matchable {
  return item.category === "flight"
    ? {
        category: item.category,
        reference: item.reference,
        title: flightTitle(item.provider),
        starts: startsOf(
          null,
          item.segments.map((leg) => leg.departure.localTime),
        ),
      }
    : { ...item, starts: startsOf(item.startsLocal, []) };
}

/** A flight starts once per leg, so a check-in reminder for the way home still matches. */
function startsOf(startsLocal: string | null, legs: (string | null)[]): string[] {
  return (legs.length > 0 ? legs : [startsLocal]).filter((start) => start !== null);
}

const flightTitle = (provider: string | null) => (provider ? `${provider} flight` : "Flight");

type NewItem = typeof tripItems.$inferInsert;

async function insertItem(
  tx: Transaction,
  tripId: string,
  source: Pick<NewItem, "sourceEmailId" | "sourceUploadId" | "status">,
  item: TripItem,
): Promise<string> {
  const [{ id }] = await tx
    .insert(tripItems)
    .values({
      tripId,
      ...source,
      category: item.category,
      provider: item.provider,
      reference: item.reference,
      details: item.details,
      issues: item.issues,
      priceMinor: item.price?.minor,
      priceCurrency: item.price?.currency,
      extractionPath: item.path,
      ...(item.category === "flight"
        ? flightColumns(item.provider, item.segments)
        : {
            kind: item.kind,
            title: item.title,
            summary: item.summary || null,
            location: item.location,
            startsLocal: item.startsLocal,
            endsLocal: item.endsLocal,
            timeZone: item.timeZone,
            endTimeZone: item.endTimeZone,
            startsAt: toDate(item.startsAt),
            endsAt: toDate(item.endsAt),
            privateDetails: item.privateDetails,
          }),
    })
    .returning({ id: tripItems.id });

  if (item.people.length > 0) {
    await tx
      .insert(tripItemPeople)
      .values(
        item.people.map((nameAsWritten, position) => ({ itemId: id, position, nameAsWritten })),
      );
  }
  if (item.category === "flight" && item.segments.length > 0) {
    await tx.insert(flightSegments).values(
      item.segments.map(({ airline, flightNumber, departure, arrival }, position) => ({
        itemId: id,
        position,
        airline,
        flightNumber,
        departureAirport: departure.airport,
        departureLocal: departure.localTime,
        departureTimeZone: departure.timeZone,
        departureAt: toDate(departure.at),
        arrivalAirport: arrival.airport,
        arrivalLocal: arrival.localTime,
        arrivalTimeZone: arrival.timeZone,
        arrivalAt: toDate(arrival.at),
      })),
    );
  }
  return id;
}

/** The shared columns of a flight: it starts with its first leg and ends with its last. */
function flightColumns(provider: string | null, legs: FlightLeg[]) {
  const start = legs.at(0)?.departure;
  const end = legs.at(-1)?.arrival;
  return {
    kind: "flight",
    title: flightTitle(provider),
    startsLocal: start?.localTime,
    endsLocal: end?.localTime,
    timeZone: start?.timeZone,
    endTimeZone: end?.timeZone === start?.timeZone ? null : end?.timeZone,
    startsAt: toDate(start?.at ?? null),
    endsAt: toDate(end?.at ?? null),
  };
}

const toDate = (at: string | null) => (at ? new Date(at) : null);

/** The trip's items as the whole group sees them, in no particular order. */
export async function listTripItems(tripId: string): Promise<SharedTripItem[]> {
  // Private details and prices aren't even read. The reference is, only to spot duplicates.
  const rows = await db.query.tripItems.findMany({
    columns: {
      tripId: false,
      privateDetails: false,
      priceMinor: false,
      priceCurrency: false,
      extractionPath: false,
      endsAt: false,
    },
    where: eq(tripItems.tripId, tripId),
    orderBy: [asc(tripItems.createdAt), asc(tripItems.id)],
  });
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const [people, segments, adders] = await Promise.all([
    db
      .select()
      .from(tripItemPeople)
      .where(inArray(tripItemPeople.itemId, ids))
      .orderBy(asc(tripItemPeople.position)),
    db
      .select()
      .from(flightSegments)
      .where(inArray(flightSegments.itemId, ids))
      .orderBy(asc(flightSegments.position)),
    db
      .select({ itemId: tripItems.id, name: travellers.name })
      .from(tripItems)
      .leftJoin(inboundEmails, eq(inboundEmails.id, tripItems.sourceEmailId))
      .leftJoin(tripUploads, eq(tripUploads.id, tripItems.sourceUploadId))
      .innerJoin(
        travellers,
        sql`${travellers.id} = coalesce(${inboundEmails.travellerId}, ${tripUploads.travellerId})`,
      )
      .where(eq(tripItems.tripId, tripId)),
  ]);

  const items = rows.map((row) => {
    const legs = segments.filter((segment) => segment.itemId === row.id).map(toLeg);
    const starts = startsOf(
      row.startsLocal,
      legs.map((leg) => leg.departure.localTime),
    );
    return { row, legs, starts };
  });

  return items.map(({ row, legs, starts }) => {
    const note = items
      .filter(({ row: other }) => other.id !== row.id && !sameSource(row, other))
      .map((other) => duplicateNote({ ...row, starts }, { ...other.row, starts: other.starts }))
      .find((found) => found !== null);
    return {
      id: row.id,
      category: row.category,
      kind: row.kind,
      title: row.title,
      summary: row.summary,
      provider: row.provider,
      location: row.location,
      startsLocal: row.startsLocal,
      endsLocal: row.endsLocal,
      timeZone: row.timeZone,
      endTimeZone: row.endTimeZone,
      startsAt: row.startsAt?.toISOString() ?? null,
      details: row.details,
      people: people
        .filter((person) => person.itemId === row.id)
        .map((person) => person.nameAsWritten),
      addedBy: adders.find((adder) => adder.itemId === row.id)?.name ?? null,
      legs,
      needsCheck: row.issues.length > 0 || note !== undefined,
      duplicateNote: note ?? null,
    };
  });
}

type Sourced = { sourceEmailId: string | null; sourceUploadId: string | null };
const sameSource = (a: Sourced, b: Sourced) =>
  (a.sourceEmailId !== null && a.sourceEmailId === b.sourceEmailId) ||
  (a.sourceUploadId !== null && a.sourceUploadId === b.sourceUploadId);

function toLeg(segment: typeof flightSegments.$inferSelect): FlightLeg {
  return {
    airline: segment.airline,
    flightNumber: segment.flightNumber,
    departure: {
      airport: segment.departureAirport,
      localTime: segment.departureLocal,
      timeZone: segment.departureTimeZone,
      at: segment.departureAt?.toISOString() ?? null,
    },
    arrival: {
      airport: segment.arrivalAirport,
      localTime: segment.arrivalLocal,
      timeZone: segment.arrivalTimeZone,
      at: segment.arrivalAt?.toISOString() ?? null,
    },
  };
}

/**
 * The trip's items with its private values hidden, wherever another booking repeats them. This also
 * covers items stored before ticket numbers were kept out of their text.
 */
export async function listSharedItems(tripId: string): Promise<SharedTripItem[]> {
  const [items, secrets] = await Promise.all([listTripItems(tripId), listTripSecrets(tripId)]);
  const hide = hider(secrets);
  // A private value can be the name a booking is under, which isn't a secret here.
  const hideInName = hider({ ...secrets, privateValues: [] });
  return items.map((item) => ({
    ...hideInItem(item, hide),
    people: item.people.map(hideInName),
    legs: item.legs.map((leg) => ({ ...leg, airline: leg.airline && hide(leg.airline) })),
  }));
}

/** Everything about the trip's items that must not appear in text the group reads. */
export async function listTripSecrets(
  tripId: string,
  tx: Transaction | typeof db = db,
): Promise<Secrets> {
  const rows = await tx
    .select({
      reference: tripItems.reference,
      privateDetails: tripItems.privateDetails,
      minor: tripItems.priceMinor,
      currency: tripItems.priceCurrency,
      kind: tripItems.kind,
      title: tripItems.title,
      summary: tripItems.summary,
      provider: tripItems.provider,
      location: tripItems.location,
      details: tripItems.details,
    })
    .from(tripItems)
    .where(eq(tripItems.tripId, tripId));
  return {
    references: rows.flatMap((row) => [
      row.reference,
      ...bookingNumbersIn(row).map(({ value }) => value),
    ]),
    privateValues: rows.flatMap((row) => row.privateDetails.map(({ value }) => value)),
    prices: rows.map(({ minor, currency }) =>
      minor !== null && currency ? { minor, currency } : null,
    ),
  };
}
