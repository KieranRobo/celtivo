import { createHash } from "node:crypto";

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db, type Transaction } from "@/db";
import {
  flightSegments,
  inboundEmails,
  travellers,
  tripItemDismissals,
  tripItemPeople,
  tripItems,
  tripUploads,
} from "@/db/schema";
import { lockTrip } from "@/features/ai-usage/repository";
import type { TripItem } from "@/features/extraction/items/schema";
import { readWhoFacts } from "@/features/whos-on/store";

import { changedFields } from "./changed-fields";
import {
  alreadyOnTrip,
  likelyMatches,
  possibleDuplicate,
  readBefore,
  type Matchable,
} from "./duplicates";
import {
  DELETED_BEFORE,
  isContradiction,
  type FlightLeg,
  type ItemVersion,
  type ReadAs,
  type SharedTripItem,
  type TripItemMatch,
} from "./schema";
import {
  bookingNumbersIn,
  hideInItem,
  hider,
  issueForGroup,
  sharedTextFields,
  valueHider,
  type Secrets,
} from "./secrets";
import { whoOf } from "./who";

/** Deleted items keep their row, so every query that lists items for people needs this. */
const isLive = isNull(tripItems.deletedAt);

/** What was saved, for the log. That has to wait until the transaction commits. */
export type AddedItem = { id: string; item: TripItem };

/** `left` are items a person has edited or deleted, which reading the email again doesn't undo. */
export type EmailItems = {
  added: AddedItem[];
  matched: AddedItem[];
  left: (AddedItem & { because: "edited" | "deleted" })[];
  replaced: number;
};

/**
 * Saves what an email yielded in place of anything it yielded before, leaving out items the
 * trip already has from elsewhere. Items added from an upload are never touched, and nor is one that someone
 * has edited or deleted.
 */
export async function replaceEmailItems(
  tx: Transaction,
  { tripId, emailId }: { tripId: string; emailId: string },
  items: TripItem[],
): Promise<EmailItems> {
  // One email at a time per trip, or two copies of a confirmation could both find no match.
  await lockTrip(tx, tripId);
  const all = await allItems(tx, tripId);
  const onTrip = all.filter((item) => !item.deletedAt);
  const ownBefore = all.filter((item) => item.sourceEmailId === emailId);
  const isKept = (item: StoredItem) => item.readAs !== null || item.deletedAt !== null;
  const replaced = ownBefore.filter((item) => !isKept(item));
  if (replaced.length > 0) {
    await tx.delete(tripItems).where(
      inArray(
        tripItems.id,
        replaced.map(({ id }) => id),
      ),
    );
  }
  const before = readBefore(
    items.map(matchable),
    ownBefore.map((item) => ({ ...item, ...item.readAs })),
  );

  // Someone may have uploaded a match for this email's item and said it was a different one. Reading
  // the email again must not take that upload for its item, which would then vanish.
  const uploaded = onTrip.filter(
    (item) => item.sourceUploadId !== null || item.sourceChatId !== null,
  );
  const keptApart = new Set(
    [...alreadyOnTrip(uploaded, ownBefore).keys()].map((index) => uploaded[index].id),
  );

  const others = onTrip.filter((item) => item.sourceEmailId !== emailId && !keptApart.has(item.id));
  const result: EmailItems = { added: [], matched: [], left: [], replaced: replaced.length };
  const fresh: { item: TripItem; previous?: StoredItem }[] = [];
  for (const [index, item] of items.entries()) {
    const previous = ownBefore[before.get(index) ?? -1];
    if (previous && isKept(previous)) {
      const because = previous.deletedAt ? "deleted" : "edited";
      result.left.push({ id: previous.id, item, because });
    } else fresh.push({ item, previous });
  }

  const incoming = fresh.map(({ item }) => matchable(item));
  const matches = alreadyOnTrip(incoming, others);
  const deleted = all.filter((item) => item.deletedAt && item.sourceEmailId !== emailId);
  const deletedMatches = alreadyOnTrip(incoming, deleted);
  const email = await tx.query.inboundEmails.findFirst({
    // The path is only set by a reading that worked.
    columns: { receivedAt: true, extractionPath: true },
    where: eq(inboundEmails.id, emailId),
  });
  for (const [index, { item, previous }] of fresh.entries()) {
    const match = others[matches.get(index) ?? -1];
    if (match) {
      result.matched.push({ id: match.id, item });
      continue;
    }
    const gone = deleted[deletedMatches.get(index) ?? -1];
    if (gone && !previous && email?.extractionPath && email.receivedAt < gone.deletedAt!) {
      // Nobody has sent this since it was deleted: an older email is only being read again.
      result.left.push({ id: gone.id, item, because: "deleted" });
      continue;
    }
    const saved = gone ? { ...item, issues: [...item.issues, DELETED_BEFORE] } : item;
    // The same row as before, so that anyone editing it is told it changed, not that it's gone.
    const row = previous && { id: previous.id, version: previous.version + 1 };
    const id = await insertItem(tx, tripId, { sourceEmailId: emailId, ...row }, saved);
    result.added.push({ id, item: saved });
  }
  return result;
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

/** What to save an item from the chat under. `id` makes adding it again do nothing. */
export type ChatItem = { id: string; item: TripItem };

/** Adds what someone said in the chat. They're their own words, so nothing is left to flag. */
export async function addChatItems(
  tx: Transaction,
  { tripId, chatId, travellerId }: { tripId: string; chatId: string; travellerId: string },
  items: ChatItem[],
): Promise<AddedItem[]> {
  const added: AddedItem[] = [];
  for (const { id, item } of items) {
    const row = { id, sourceChatId: chatId, addedBy: travellerId, status: "confirmed" as const };
    const checked = { ...item, issues: [] };
    added.push({ id: await insertItem(tx, tripId, row, checked), item: checked });
  }
  return added;
}

/** What one chat message has added already, deleted or not. */
export async function findChatItems(
  tx: Transaction | typeof db,
  tripId: string,
  chatId: string,
): Promise<{ id: string; isDeleted: boolean }[]> {
  const rows = await tx
    .select({ id: tripItems.id, deletedAt: tripItems.deletedAt })
    .from(tripItems)
    .where(and(eq(tripItems.tripId, tripId), eq(tripItems.sourceChatId, chatId)))
    .orderBy(asc(tripItems.createdAt), asc(tripItems.id));
  return rows.map(({ id, deletedAt }) => ({ id, isDeleted: deletedAt !== null }));
}

/** Which private values each item has, never what they are. */
export async function listHidden(
  tripId: string,
): Promise<Map<string, { reference: boolean; price: boolean; privateDetails: number }>> {
  const rows = await db
    .select({
      id: tripItems.id,
      reference: sql<boolean>`${tripItems.reference} is not null`,
      price: sql<boolean>`${tripItems.priceMinor} is not null`,
      privateDetails: sql<number>`jsonb_array_length(${tripItems.privateDetails})`,
    })
    .from(tripItems)
    .where(and(eq(tripItems.tripId, tripId), isLive));
  return new Map(rows.map(({ id, ...hidden }) => [id, hidden]));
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
  const onTrip = (await allItems(tx, tripId)).filter((item) => !item.deletedAt);
  const hide = hider(await listTripSecrets(tripId, tx));
  return items.map((item) =>
    likelyMatches(matchable(item), onTrip).map((index) => {
      const { id, title, starts } = onTrip[index];
      return { id, title: hide(title), startsLocal: starts.at(0) ?? null };
    }),
  );
}

type StoredItem = Awaited<ReturnType<typeof allItems>>[number];

/** What duplicates are matched on, for every item, deleted ones included. */
async function allItems(tx: Transaction | typeof db, tripId: string) {
  const rows = await tx
    .select({
      id: tripItems.id,
      category: tripItems.category,
      reference: tripItems.reference,
      kind: tripItems.kind,
      title: tripItems.title,
      location: tripItems.location,
      endLocation: tripItems.endLocation,
      startsLocal: tripItems.startsLocal,
      sourceEmailId: tripItems.sourceEmailId,
      sourceUploadId: tripItems.sourceUploadId,
      sourceChatId: tripItems.sourceChatId,
      version: tripItems.version,
      readAs: tripItems.readAs,
      deletedAt: tripItems.deletedAt,
    })
    .from(tripItems)
    .where(eq(tripItems.tripId, tripId))
    .orderBy(asc(tripItems.createdAt), asc(tripItems.id));
  const legs = await tx
    .select({
      itemId: flightSegments.itemId,
      startsLocal: flightSegments.departureLocal,
      from: flightSegments.departureAirport,
      to: flightSegments.arrivalAirport,
    })
    .from(flightSegments)
    .innerJoin(tripItems, eq(tripItems.id, flightSegments.itemId))
    .where(eq(tripItems.tripId, tripId))
    .orderBy(asc(flightSegments.position));
  return rows.map((row) => {
    const own = legs.filter((leg) => leg.itemId === row.id);
    return {
      ...row,
      starts: startsOf(
        row.startsLocal,
        own.map((leg) => leg.startsLocal),
      ),
      airports: own.map(({ from, to }): Airports => [from, to]),
    };
  });
}

type Airports = [from: string | null, to: string | null];

/** Possible duplicates that someone has said are fine, by `pairKey`, each with the hash it was said about. */
async function dismissals(tx: Transaction | typeof db, tripId: string) {
  const rows = await tx
    .select()
    .from(tripItemDismissals)
    .where(eq(tripItemDismissals.tripId, tripId));
  return new Map(rows.map((row) => [pairKey(row.itemId, row.otherId), row.basis]));
}

const pairOf = (a: string, b: string) => (a < b ? [a, b] : [b, a]);
const pairKey = (a: string, b: string) => pairOf(a, b).join();

type Comparable = Parameters<typeof possibleDuplicate>[0] & Sourced & { id: string };

/** Why two items may be the same, unless they came together or someone has said they're fine. */
function openDuplicate(a: Comparable, b: Comparable, dismissed: Map<string, string>) {
  if (a.id === b.id || sameSource(a, b)) return null;
  const found = possibleDuplicate(a, b);
  if (!found) return null;
  const basis = createHash("sha256").update(found.basis).digest("hex");
  return dismissed.get(pairKey(a.id, b.id)) === basis ? null : { note: found.note, basis };
}

/**
 * Remembers that two items which may be the same are fine, until what they were compared on changes. They
 * have to be as the person saw them, unless there's nothing left to dismiss. Lock the trip first.
 */
export async function dismissDuplicate(
  tx: Transaction,
  tripId: string,
  seen: ItemVersion,
  seenOther: ItemVersion,
): Promise<"dismissed" | "nothing" | "changed"> {
  const items = (await allItems(tx, tripId)).filter((item) => !item.deletedAt);
  const item = items.find(({ id }) => id === seen.id);
  const other = items.find(({ id }) => id === seenOther.id);
  const found = item && other && openDuplicate(item, other, await dismissals(tx, tripId));
  if (!found) return "nothing";
  if (item.version !== seen.version || other.version !== seenOther.version) return "changed";
  await saveDismissal(tx, tripId, item.id, other.id, found.basis);
  return "dismissed";
}

/**
 * Remembers that items just added aren't the ones they matched, as whoever added them said so. `matches`
 * are the ids they were asked about. Lock the trip first.
 */
export async function dismissMatches(
  tx: Transaction,
  tripId: string,
  added: { id: string; matches: string[] }[],
) {
  if (added.every(({ matches }) => matches.length === 0)) return;
  const items = (await allItems(tx, tripId)).filter((item) => !item.deletedAt);
  const dismissed = await dismissals(tx, tripId);
  const find = (wanted: string) => items.find(({ id }) => id === wanted);
  for (const { id, matches } of added) {
    for (const match of matches) {
      const [item, other] = [find(id), find(match)];
      const found = item && other && openDuplicate(item, other, dismissed);
      if (found) await saveDismissal(tx, tripId, id, match, found.basis);
    }
  }
}

async function saveDismissal(
  tx: Transaction,
  tripId: string,
  one: string,
  two: string,
  basis: string,
) {
  const [itemId, otherId] = pairOf(one, two);
  await tx
    .insert(tripItemDismissals)
    .values({ tripId, itemId, otherId, basis })
    .onConflictDoUpdate({
      target: [tripItemDismissals.tripId, tripItemDismissals.itemId, tripItemDismissals.otherId],
      set: { basis, createdAt: sql`now()` },
    });
}

function matchable(item: TripItem): Matchable {
  return item.category === "flight"
    ? {
        category: item.category,
        kind: "flight",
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
  row: Pick<
    NewItem,
    "id" | "version" | "sourceEmailId" | "sourceUploadId" | "sourceChatId" | "addedBy" | "status"
  >,
  item: TripItem,
): Promise<string> {
  const [{ id }] = await tx
    .insert(tripItems)
    .values({ tripId, ...row, ...itemColumns(item) })
    .returning({ id: tripItems.id });
  await insertPeopleAndLegs(tx, id, item);
  return id;
}

/** What the item says, as columns. Empty ones are null, not undefined, which an update would skip. */
function itemColumns(item: TripItem) {
  return {
    category: item.category,
    provider: item.provider,
    reference: item.reference,
    details: item.details,
    issues: item.issues,
    priceMinor: item.price?.minor ?? null,
    priceCurrency: item.price?.currency ?? null,
    extractionPath: item.path,
    ...(item.category === "flight"
      ? flightColumns(item.provider, item.segments)
      : {
          kind: item.kind,
          title: item.title,
          summary: item.summary || null,
          location: item.location,
          endLocation: item.endLocation,
          startsLocal: item.startsLocal,
          endsLocal: item.endsLocal,
          timeZone: item.timeZone,
          endTimeZone: item.endTimeZone,
          startsAt: toDate(item.startsAt),
          endsAt: toDate(item.endsAt),
          privateDetails: item.privateDetails,
        }),
  };
}

async function insertPeopleAndLegs(tx: Transaction, id: string, item: TripItem) {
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
}

/** An item as it's stored, private values included, for changing it. Never send it to a browser. */
export type EditableItem = {
  item: TripItem;
  version: number;
  isDeleted: boolean;
};

/** One of the trip's items, deleted or not. An item of another trip isn't found. */
export async function findItem(
  tx: Transaction | typeof db,
  tripId: string,
  id: string,
): Promise<EditableItem | null> {
  // The version comes first: if someone saves in between, it's too old and saving over it is refused.
  const row = await tx.query.tripItems.findFirst({
    where: and(eq(tripItems.id, id), eq(tripItems.tripId, tripId)),
  });
  if (!row) return null;
  const people = await tx
    .select({ name: tripItemPeople.nameAsWritten })
    .from(tripItemPeople)
    .where(eq(tripItemPeople.itemId, id))
    .orderBy(asc(tripItemPeople.position));
  const base = {
    provider: row.provider,
    reference: row.reference,
    people: people.map(({ name }) => name),
    details: row.details,
    price:
      row.priceMinor !== null && row.priceCurrency
        ? { minor: row.priceMinor, currency: row.priceCurrency }
        : null,
    path: row.extractionPath,
    issues: row.issues,
  };
  const found = { version: row.version, isDeleted: row.deletedAt !== null };
  if (row.category === "flight") {
    const legs = await tx
      .select()
      .from(flightSegments)
      .where(eq(flightSegments.itemId, id))
      .orderBy(asc(flightSegments.position));
    return { ...found, item: { ...base, category: row.category, segments: legs.map(toLeg) } };
  }
  return {
    ...found,
    item: {
      ...base,
      category: row.category,
      kind: row.kind,
      title: row.title,
      summary: row.summary ?? "",
      location: row.location,
      endLocation: row.endLocation,
      startsLocal: row.startsLocal,
      endsLocal: row.endsLocal,
      timeZone: row.timeZone,
      endTimeZone: row.endTimeZone,
      startsAt: row.startsAt?.toISOString() ?? null,
      endsAt: row.endsAt?.toISOString() ?? null,
      privateDetails: row.privateDetails,
    },
  };
}

/** Replaces what an item says with a person's edit of it. Lock the trip and check the version first. */
export async function updateItem(tx: Transaction, id: string, before: TripItem, item: TripItem) {
  const { category, title, starts } = matchable(before);
  const readAs: ReadAs = { category, title, starts };
  await tx
    .update(tripItems)
    .set({
      ...itemColumns(item),
      status: "confirmed",
      version: sql`${tripItems.version} + 1`,
      readAs: sql`coalesce(${tripItems.readAs}, ${JSON.stringify(readAs)}::jsonb)`,
    })
    .where(eq(tripItems.id, id));
  await tx.delete(tripItemPeople).where(eq(tripItemPeople.itemId, id));
  await tx.delete(flightSegments).where(eq(flightSegments.itemId, id));
  await insertPeopleAndLegs(tx, id, item);
}

/** Takes an item off the trip, or puts it back. */
export async function setDeleted(tx: Transaction, id: string, isDeleted: boolean) {
  await tx
    .update(tripItems)
    // Deleting it again keeps the first time.
    .set({ deletedAt: isDeleted ? sql`coalesce(${tripItems.deletedAt}, now())` : null })
    .where(eq(tripItems.id, id));
}

/**
 * Hides values for good in the rest of the trip's text and its emails' subjects. The page hides a private
 * value wherever it turns up only while an item still has it, so clearing one would otherwise reveal it.
 */
export async function hideForGood(tx: Transaction, tripId: string, dropped: Secrets) {
  const hide = valueHider(dropped);
  const items = await tx
    .select({
      id: tripItems.id,
      kind: tripItems.kind,
      title: tripItems.title,
      summary: tripItems.summary,
      provider: tripItems.provider,
      location: tripItems.location,
      endLocation: tripItems.endLocation,
      details: tripItems.details,
    })
    .from(tripItems)
    .where(eq(tripItems.tripId, tripId));
  for (const item of items) {
    const safe = {
      ...item,
      details: item.details.map(({ label, value }) => ({ label: hide(label), value: hide(value) })),
    };
    for (const field of sharedTextFields) {
      const text = item[field];
      if (text) Object.assign(safe, { [field]: hide(text) });
    }
    if (changedFields(item, safe).length > 0) {
      const { id, ...text } = safe;
      await tx.update(tripItems).set(text).where(eq(tripItems.id, id));
    }
  }
  await hideInNames(tx, tripId, dropped);
  const emails = await tx
    .select({ id: inboundEmails.id, subject: inboundEmails.subject })
    .from(inboundEmails)
    .where(eq(inboundEmails.tripId, tripId));
  for (const { id, subject } of emails) {
    const safe = subject && hide(subject);
    if (safe !== subject) {
      await tx.update(inboundEmails).set({ subject: safe }).where(eq(inboundEmails.id, id));
    }
  }
}

/** The same for people's names and airlines. A private value can be someone's name, which stays. */
async function hideInNames(tx: Transaction, tripId: string, dropped: Secrets) {
  const hide = valueHider(dropped);
  const hideInName = valueHider({ ...dropped, privateValues: [] });
  const people = await tx
    .select({
      itemId: tripItemPeople.itemId,
      position: tripItemPeople.position,
      name: tripItemPeople.nameAsWritten,
    })
    .from(tripItemPeople)
    .innerJoin(tripItems, eq(tripItems.id, tripItemPeople.itemId))
    .where(eq(tripItems.tripId, tripId));
  for (const { itemId, position, name } of people) {
    const nameAsWritten = hideInName(name);
    if (nameAsWritten === name) continue;
    await tx
      .update(tripItemPeople)
      .set({ nameAsWritten })
      .where(and(eq(tripItemPeople.itemId, itemId), eq(tripItemPeople.position, position)));
  }
  const legs = await tx
    .select({
      itemId: flightSegments.itemId,
      position: flightSegments.position,
      airline: flightSegments.airline,
    })
    .from(flightSegments)
    .innerJoin(tripItems, eq(tripItems.id, flightSegments.itemId))
    .where(eq(tripItems.tripId, tripId));
  for (const { itemId, position, airline } of legs) {
    const safe = airline && hide(airline);
    if (safe === airline) continue;
    await tx
      .update(flightSegments)
      .set({ airline: safe })
      .where(and(eq(flightSegments.itemId, itemId), eq(flightSegments.position, position)));
  }
}

/** The shared columns of a flight: it starts with its first leg and ends with its last. */
function flightColumns(provider: string | null, legs: FlightLeg[]) {
  const start = legs.at(0)?.departure;
  const end = legs.at(-1)?.arrival;
  return {
    kind: "flight",
    title: flightTitle(provider),
    startsLocal: start?.localTime ?? null,
    endsLocal: end?.localTime ?? null,
    timeZone: start?.timeZone ?? null,
    endTimeZone: (end?.timeZone !== start?.timeZone && end?.timeZone) || null,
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
      readAs: false,
      deletedAt: false,
    },
    where: and(eq(tripItems.tripId, tripId), isLive),
    orderBy: [asc(tripItems.createdAt), asc(tripItems.id)],
  });
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const [people, segments, adders, dismissed, facts] = await Promise.all([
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
        sql`${travellers.id} = coalesce(${tripItems.addedBy}, ${inboundEmails.travellerId}, ${tripUploads.travellerId})`,
      )
      .where(eq(tripItems.tripId, tripId)),
    dismissals(db, tripId),
    readWhoFacts(db, tripId),
  ]);

  const items = rows.map((row) => {
    const legs = segments.filter((segment) => segment.itemId === row.id).map(toLeg);
    const starts = startsOf(
      row.startsLocal,
      legs.map((leg) => leg.departure.localTime),
    );
    const airports = legs.map(({ departure, arrival }): Airports => [
      departure.airport,
      arrival.airport,
    ]);
    return { row, legs, comparable: { ...row, starts, airports } };
  });

  return items.map(({ row, legs, comparable }) => {
    // One at a time: whoever says this one is fine is then asked about the next.
    const [duplicate] = items.flatMap((other) => {
      const found = openDuplicate(comparable, other.comparable, dismissed);
      return found ? [{ note: found.note, id: other.row.id, version: other.row.version }] : [];
    });
    const names = people
      .filter((person) => person.itemId === row.id)
      .map((person) => person.nameAsWritten);
    return {
      id: row.id,
      category: row.category,
      kind: row.kind,
      title: row.title,
      summary: row.summary,
      provider: row.provider,
      location: row.location,
      endLocation: row.endLocation,
      startsLocal: row.startsLocal,
      endsLocal: row.endsLocal,
      timeZone: row.timeZone,
      endTimeZone: row.endTimeZone,
      startsAt: row.startsAt?.toISOString() ?? null,
      details: row.details,
      people: names,
      who: whoOf(
        { category: row.category, people: names },
        facts.choices.get(row.id),
        facts.travellers,
        facts.known,
      ),
      addedBy: adders.find((adder) => adder.itemId === row.id)?.name ?? null,
      legs,
      version: row.version,
      needsCheck: row.issues.length > 0 || duplicate !== undefined,
      duplicateNote: duplicate?.note ?? null,
      duplicate: duplicate ? { id: duplicate.id, version: duplicate.version } : null,
      issues: row.issues.map((issue) => issueForGroup(issue, (text) => text)),
      mustFix: row.issues.some(isContradiction),
    };
  });
}

const SOURCES = ["sourceEmailId", "sourceUploadId", "sourceChatId"] as const;
type Sourced = Record<(typeof SOURCES)[number], string | null>;
const sameSource = (a: Sourced, b: Sourced) =>
  SOURCES.some((source) => a[source] !== null && a[source] === b[source]);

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
    who: {
      ...item.who,
      names: item.who.names.map((one) => ({ ...one, name: hideInName(one.name) })),
    },
    issues: item.issues.map(hide),
    legs: item.legs.map((leg) => ({ ...leg, airline: leg.airline && hide(leg.airline) })),
  }));
}

/**
 * Everything about the trip's items that must not appear in text the group reads. Deleted items count
 * too, or deleting one would reveal its values wherever else they turn up.
 */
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
      endLocation: tripItems.endLocation,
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
