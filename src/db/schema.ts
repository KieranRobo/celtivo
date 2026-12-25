import { sql } from "drizzle-orm";
import {
  bigint,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Relative imports: drizzle-kit loads this file outside Next and doesn't resolve "@/".
import { aiCallPurposeValues } from "../features/ai-usage/schema";
import { inboundEmailStatusValues } from "../features/inbound/schema";
import {
  extractionPathValues,
  tripItemCategories,
  tripItemStatusValues,
  type Detail,
  type ReadAs,
} from "../features/trip-items/schema";
import type { WhoIsOn } from "../features/trip-items/who";
import {
  uploadFailureValues,
  uploadKindValues,
  uploadStatusValues,
  type UploadResult,
} from "../features/uploads/schema";

// Columns are camelCase here and snake_case in Postgres (see `casing` in
// drizzle.config.ts and ./index.ts). After changing this file, run
// `pnpm db:generate` and commit the SQL it writes to drizzle/.

export const trips = pgTable("trips", {
  id: uuid().primaryKey().defaultRandom(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  destination: text(),
  roughDates: text(),
  // No longer asked for or shown: the list of travellers replaced it. Kept for older trips.
  groupSize: text(),
  // The secret in the trip's own forwarding address (see features/inbound/address.ts). Travellers
  // have one each now, but this one still works; its mail isn't put down to anyone.
  inboundToken: text().notNull().unique(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

// The people going on a trip. Someone removed keeps their row, so what they added keeps their name.
export const travellers = pgTable(
  "travellers",
  {
    id: uuid().primaryKey().defaultRandom(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    name: text().notNull(),
    // The secret in their own forwarding address, which says who an email came through.
    inboundToken: text().notNull().unique(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamptz(),
  },
  (table) => [
    // People pick themselves by name, so two can't share one.
    uniqueIndex("travellers_name_index")
      .on(table.tripId, sql`lower(${table.name})`)
      .where(sql`${table.removedAt} is null`),
  ],
);

// One row per email the Worker accepted for a trip. The raw message lives in R2 under
// `rawKey`; the header fields are read on arrival, the rest by the extraction job.
// The table doubles as the job's queue: `status` is the job state.
export const inboundEmails = pgTable(
  "inbound_emails",
  {
    id: uuid().primaryKey().defaultRandom(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    // Whose address it was sent to. That isn't proof of who sent it. Null for the trip's address.
    travellerId: uuid().references(() => travellers.id, { onDelete: "set null" }),
    rawKey: text().notNull().unique(),
    rawSize: integer().notNull(),
    // SMTP envelope: who actually delivered it, and the trip address it was sent to.
    envelopeFrom: text().notNull(),
    envelopeTo: text().notNull(),
    headerFrom: text(),
    headerFromName: text(),
    subject: text(),
    messageId: text(),
    sentAt: timestamp({ withTimezone: true }),
    // SPF/DKIM/DMARC verdicts, kept for sender checks once members have accounts.
    authResults: text(),
    status: text({ enum: inboundEmailStatusValues }).notNull().default("received"),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),

    // Extraction job bookkeeping.
    attempts: integer().notNull().default(0),
    retryAt: timestamptz(),
    lockedUntil: timestamptz(),
    processedAt: timestamptz(),
    extractionPath: text({ enum: extractionPathValues }),
    // The latest read only. Every call ever made, and what it cost, is in ai_calls.
    model: text(),
    inputTokens: integer(),
    outputTokens: integer(),
    error: text(),
    // Plans Claude listed but never filled in: someone should look at the email.
    missingParts: jsonb().$type<string[]>().notNull().default([]),
  },
  (table) => [
    // The same message delivered twice (e.g. a Worker retry) is stored once.
    unique().on(table.tripId, table.messageId),
    index().on(table.tripId, table.receivedAt),
    // What the job scans for work.
    index("inbound_emails_pending_index")
      .on(table.receivedAt)
      .where(sql`${table.status} in ('received', 'extracting')`),
  ],
);

// One row per upload of screenshots or pasted text. The original is never stored: it's read during
// the upload request and dropped. `result` is what Claude read, kept only until the uploader
// confirms or discards it, and for 7 days at most. Rows stay, to count towards the daily limit.
export const tripUploads = pgTable(
  "trip_uploads",
  {
    // Chosen by the browser, so it can ask about an upload whose response never arrived.
    id: uuid().primaryKey(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    // Who the uploader said they are: a label, not a login. Null before travellers existed.
    travellerId: uuid().references(() => travellers.id, { onDelete: "set null" }),
    // SHA-256 of a secret only the uploading browser holds. Without it an upload can't be seen.
    secretHash: text().notNull(),
    kind: text({ enum: uploadKindValues }).notNull(),
    status: text({ enum: uploadStatusValues }).notNull().default("reading"),
    // After this, one still "reading" was cut off by a restart and counts as failed.
    readingUntil: timestamptz().notNull(),
    // Claude calls set aside for it out of the trip's daily cap.
    callsReserved: integer().notNull(),
    failure: text({ enum: uploadFailureValues }),
    // Private: holds references and door codes the group must not see.
    result: jsonb().$type<UploadResult>(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index().on(table.tripId, table.createdAt),
    // What the clean-up looks through.
    index("trip_uploads_open_index")
      .on(table.createdAt)
      .where(sql`${table.status} in ('reading', 'ready')`),
  ],
);

// One row per Claude call that reported its tokens, including retries, re-reads and calls whose
// answer was unusable. Rows are only ever added, so a trip's total never goes down.
export const aiCalls = pgTable(
  "ai_calls",
  {
    id: uuid().primaryKey().defaultRandom(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    emailId: uuid().references(() => inboundEmails.id, { onDelete: "set null" }),
    uploadId: uuid().references(() => tripUploads.id, { onDelete: "set null" }),
    purpose: text({ enum: aiCallPurposeValues }).notNull(),
    model: text().notNull(),
    inputTokens: integer().notNull(),
    outputTokens: integer().notNull(),
    // US dollars at the price when the call was made; null when the model had no known price.
    // Decimal, not integer cents: one email costs about a tenth of a cent.
    costUsd: numeric({ precision: 14, scale: 9 }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index().on(table.tripId, table.createdAt), index().on(table.uploadId)],
);

// Anything on the trip: a flight, a hotel, a ferry, a babysitter. The columns are what the app
// sorts, matches and checks on; everything else worth showing is in `details`. Flights also have
// flight_segments. The design is in docs/product/trip-page.md.
export const tripItems = pgTable(
  "trip_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    category: text({ enum: tripItemCategories }).notNull(),
    // Free text: "car rental", "ski lesson".
    kind: text().notNull(),
    title: text().notNull(),
    summary: text(),
    // Where it is, or where a journey starts.
    location: text(),
    // Where a journey ends, if that's known separately. Null on older items, whose `location` may name both
    // ends. Flights have legs instead.
    endLocation: text(),
    // As printed: "2027-06-11T15:00", or "2027-06-11" when no time was given. Text, because a
    // timestamp can't tell that date from midnight. For a flight, its first and last leg.
    startsLocal: text(),
    endsLocal: text(),
    timeZone: text(),
    // Only when it ends in another zone.
    endTimeZone: text(),
    // The instants, for sorting; null without both a time and a zone.
    startsAt: timestamptz(),
    endsAt: timestamptz(),
    details: jsonb().$type<Detail[]>().notNull().default([]),
    // Who the booking is with: an airline, or the agency that sold it.
    provider: text(),
    status: text({ enum: tripItemStatusValues }).notNull().default("pending_review"),
    // What our checks found wrong with it.
    issues: jsonb().$type<string[]>().notNull().default([]),

    // Private: never shown to the group.
    reference: text(),
    privateDetails: jsonb().$type<Detail[]>().notNull().default([]),
    // The booking's total in minor units (pence, cents), for splitting expenses later.
    priceMinor: bigint({ mode: "number" }),
    priceCurrency: text(),

    // Where it came from: one of the three.
    sourceEmailId: uuid().references(() => inboundEmails.id, { onDelete: "set null" }),
    sourceUploadId: uuid().references(() => tripUploads.id, { onDelete: "set null" }),
    // The chat message that added it, by the id the browser gave it. The message itself isn't stored, so
    // this points at nothing: it stops one that's sent twice from adding twice.
    sourceChatId: uuid(),
    // Who added it by chat. For the other two, the email or upload says.
    addedBy: uuid().references(() => travellers.id, { onDelete: "set null" }),
    extractionPath: text({ enum: extractionPathValues }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),

    // Goes up with every change, so someone saving over a newer version can be told.
    version: integer().notNull().default(0),
    // What it said when it was read, kept from the first edit on. Set means a person has edited it, and
    // reading its email again leaves it alone.
    readAs: jsonb().$type<ReadAs>(),
    // Taken off the trip. The row stays, so it can be put back and so that reading its email again
    // doesn't bring it back. Whatever lists items has to leave these out.
    deletedAt: timestamptz(),
  },
  // Duplicates are matched in code (features/trip-items/duplicates.ts), not by a unique key: a
  // package can hold two stays under one reference.
  (table) => [index().on(table.tripId), index().on(table.sourceEmailId)],
);

// "Looks right" on a possible duplicate: these two items were compared and are fine as they are. Kept by
// what they were compared on, so the warning returns if that changes.
export const tripItemDismissals = pgTable(
  "trip_item_dismissals",
  {
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    // The lower id of the two, then the higher. Not foreign keys: reading an email again deletes its items
    // and adds them back under the same ids, which shouldn't forget this.
    itemId: uuid().notNull(),
    otherId: uuid().notNull(),
    // A hash of `basis` in features/trip-items/duplicates.ts, which holds references.
    basis: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.tripId, table.itemId, table.otherId] })],
);

// Who someone said a plan is for. Only what a person chose: until then it's worked out from the names on the
// booking (features/trip-items/who.ts), so nothing we guessed is ever stored.
export const tripItemWho = pgTable(
  "trip_item_who",
  {
    // Not a foreign key, as in trip_item_dismissals: reading an email again mustn't forget what was chosen.
    itemId: uuid().primaryKey(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    // "everyone", which includes people who join later, or a list of traveller ids. An empty list means
    // someone said it isn't known. Null once the choice is undone, when the names count again. Someone taken
    // off the trip stays in here and is left out when it's read, so adding them back restores their plans.
    choice: jsonb().$type<WhoIsOn>(),
    // Goes up with every change. Apart from the item's own, so that this and an edit don't get in each other's way.
    version: integer().notNull().default(1),
  },
  (table) => [index().on(table.tripId)],
);

// Whose name it is when a booking says "James" and the trip says "Jimmy". Asked once for each trip.
export const tripBookingNames = pgTable(
  "trip_booking_names",
  {
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    // First and last name in lower case, however the booking writes them (`bookingNameKey` in
    // features/trip-items/people.ts).
    nameKey: text().notNull(),
    // Null when it's someone who isn't on the list.
    travellerId: uuid().references(() => travellers.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.tripId, table.nameKey] })],
);

// The people named on an item, exactly as written ("SMITH/SAM MR"). Who that makes it for is worked out in
// features/trip-items/who.ts.
export const tripItemPeople = pgTable(
  "trip_item_people",
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid()
      .notNull()
      .references(() => tripItems.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    nameAsWritten: text().notNull(),
  },
  (table) => [index().on(table.itemId)],
);

// One row per leg of a flight. Local times are the airport's wall clock, as on trip_items.
// Anything the email didn't say is null, such as a flight number the airline hasn't confirmed.
export const flightSegments = pgTable(
  "flight_segments",
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid()
      .notNull()
      .references(() => tripItems.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    airline: text(),
    flightNumber: text(),
    departureAirport: text(),
    departureLocal: text(),
    departureTimeZone: text(),
    departureAt: timestamptz(),
    arrivalAirport: text(),
    arrivalLocal: text(),
    arrivalTimeZone: text(),
    arrivalAt: timestamptz(),
  },
  (table) => [index().on(table.itemId)],
);

// Unused since the AI page plan was removed (docs/product/trip-page.md). The table stays until the version
// that reads it is no longer running anywhere, so that a deploy or a rollback can't break; then drop it.
export const tripPages = pgTable("trip_pages", {
  tripId: uuid()
    .primaryKey()
    .references(() => trips.id, { onDelete: "cascade" }),

  // The last good plan, and what the items said when it was made. Null until the first one.
  plan: jsonb(),
  itemsHash: text(),
  // By item id, to tell which notes may no longer be true.
  itemHashes: jsonb(),
  generatedAt: timestamptz(),
  model: text(),
  inputTokens: integer(),
  outputTokens: integer(),

  // The items as last seen, and since when: the step waits for them to settle.
  seenHash: text().notNull(),
  seenAt: timestamptz().notNull(),
  // When to make a new plan though nothing changed. Null when it isn't near the trip.
  refreshAt: timestamptz(),
  // When each run in the last day started, for the daily limit.
  recentRuns: timestamptz().array().notNull().default([]),
  // Failures since the last good plan or change.
  attempts: integer().notNull().default(0),
  retryAt: timestamptz(),
  lockedUntil: timestamptz(),
  error: text(),
});

function timestamptz() {
  return timestamp({ withTimezone: true });
}
