import { and, count, desc, eq, gt, inArray, lt, sql } from "drizzle-orm";

import { db, type Transaction } from "@/db";
import { trips, tripUploads } from "@/db/schema";
import { aiCallsLeft, lockTrip } from "@/features/ai-usage/repository";
import { MAX_CALLS_PER_READ } from "@/features/extraction/ai";
import type { ReviewItem } from "@/features/extraction/items/schema";
import { isOnTrip } from "@/features/travellers/repository";
import { editedFields, logItems } from "@/features/trip-items/log";
import {
  addUploadItems,
  dismissMatches,
  matchesOnTrip,
  type AddedItem,
} from "@/features/trip-items/repository";
import type { WhoAnswer } from "@/features/whos-on/schema";
import { checkChoice, readWhoFacts, saveChoice } from "@/features/whos-on/store";
import { log } from "@/lib/log";

import { checkReviewItems, toReviewItem } from "./review";
import {
  KEEP_RESULT_DAYS,
  UPLOADS_PER_DAY,
  type ConfirmOutcome,
  type PendingUpload,
  type UploadFailure,
  type UploadKind,
  type UploadResult,
} from "./schema";

/** The trip, and the browser asking: every query here is limited to both. */
export type Uploader = { tripId: string; secretHash: string };

export async function findTripForUpload(slug: string) {
  return db.query.trips.findFirst({
    columns: { id: true, destination: true, roughDates: true },
    where: eq(trips.slug, slug),
  });
}

const inLastDay = gt(tripUploads.createdAt, sql`now() - interval '1 day'`);
const isKept = gt(tripUploads.createdAt, sql`now() - make_interval(days => ${KEEP_RESULT_DAYS})`);

type Limits = { refused: "upload-limit" | "ai-limit" } | { refused: null; callsLeft: number };

/** Locks the trip, so uploads arriving together are counted one at a time. */
async function checkLimits(tx: Transaction, tripId: string): Promise<Limits> {
  const callsLeft = await aiCallsLeft(tx, tripId);
  const [{ uploads }] = await tx
    .select({ uploads: count() })
    .from(tripUploads)
    .where(and(eq(tripUploads.tripId, tripId), inLastDay));
  if (uploads >= UPLOADS_PER_DAY) return { refused: "upload-limit" };
  return callsLeft === 0 ? { refused: "ai-limit" } : { refused: null, callsLeft };
}

/** Whether the trip could take an upload now, to answer before receiving a large one. */
export async function uploadLimitReached(tripId: string) {
  return (await db.transaction((tx) => checkLimits(tx, tripId))).refused;
}

/**
 * Records that an upload is about to be read, and sets aside its Claude calls. Returns how many it
 * may make, or why it can't be read.
 */
export async function startUpload(
  { tripId, secretHash }: Uploader,
  upload: { id: string; travellerId: string; kind: UploadKind; seconds: number },
): Promise<number | "upload-limit" | "ai-limit" | "no-traveller" | "invalid"> {
  return db.transaction(async (tx) => {
    const limits = await checkLimits(tx, tripId);
    if (limits.refused) return limits.refused;
    if (!(await isOnTrip(tx, tripId, upload.travellerId))) return "no-traveller";
    const callsReserved = Math.min(limits.callsLeft, MAX_CALLS_PER_READ);
    const [row] = await tx
      .insert(tripUploads)
      .values({
        id: upload.id,
        tripId,
        travellerId: upload.travellerId,
        secretHash,
        kind: upload.kind,
        callsReserved,
        readingUntil: sql`now() + make_interval(secs => ${upload.seconds})`,
      })
      .onConflictDoNothing()
      .returning({ id: tripUploads.id });
    // The browser picks a new id each time, so one that's taken isn't from our page.
    return row ? callsReserved : "invalid";
  });
}

/** Saves how a read ended, unless it ran so late that it already counts as failed. Returns whether it did. */
export async function finishUpload(
  id: string,
  end:
    | { status: "ready"; result: UploadResult }
    | { status: "empty" }
    | { status: "failed"; failure: UploadFailure },
): Promise<boolean> {
  const saved = await db
    .update(tripUploads)
    .set(end)
    .where(and(eq(tripUploads.id, id), eq(tripUploads.status, "reading")))
    .returning({ id: tripUploads.id });
  return saved.length > 0;
}

/** What this browser has uploaded to the trip and not dealt with yet, newest first. */
export async function listPendingUploads(uploader: Uploader): Promise<PendingUpload[]> {
  await failInterrupted(uploader.tripId);
  const rows = await db.query.tripUploads.findMany({
    where: and(
      eq(tripUploads.tripId, uploader.tripId),
      eq(tripUploads.secretHash, uploader.secretHash),
      inArray(tripUploads.status, ["reading", "ready", "empty", "failed"]),
      isKept,
    ),
    orderBy: desc(tripUploads.createdAt),
  });
  return Promise.all(
    rows.map(async (row) => {
      const items = row.result?.items ?? [];
      const matches = items.length > 0 ? await matchesOnTrip(db, uploader.tripId, items) : [];
      return {
        id: row.id,
        kind: row.kind,
        status: row.status as PendingUpload["status"],
        failure: row.failure,
        entries: items.map((item, index) => ({
          item: toReviewItem(item),
          issues: item.issues,
          matches: matches[index],
        })),
        uncertain: row.result?.uncertain ?? [],
        missing: row.result?.missing ?? [],
      };
    }),
  );
}

export type ConfirmedEntry = {
  item: ReviewItem;
  /** Items on the trip that the uploader was shown, and said are different. */
  notSameAs: string[];
  /** Who it's for, if they said. */
  who?: WhoAnswer;
};

/**
 * Adds the uploader's reviewed items to the trip and clears the result. Confirming again changes
 * nothing. A match they haven't been asked about stops it, so nothing is merged or doubled silently.
 */
export async function confirmUpload(
  { tripId, secretHash }: Uploader,
  id: string,
  entries: ConfirmedEntry[],
): Promise<ConfirmOutcome> {
  let done: { read: ReviewItem[]; added: AddedItem[] } | undefined;
  const result = await db.transaction(async (tx): Promise<ConfirmOutcome> => {
    const [upload] = await tx
      .select({ status: tripUploads.status })
      .from(tripUploads)
      .where(ownUpload({ tripId, secretHash }, id))
      .for("update");
    if (upload?.status === "confirmed") return { outcome: "confirmed" };

    // Locks the trip too, so two uploads of one booking can't both find no match.
    await lockTrip(tx, tripId);
    const [open] = await tx
      .select({ result: tripUploads.result })
      .from(tripUploads)
      .where(and(ownUpload({ tripId, secretHash }, id), eq(tripUploads.status, "ready"), isKept));
    if (!open) return { outcome: "gone" };

    const { items, problems } = checkReviewItems(entries.map((entry) => entry.item));
    if (problems.length > 0) return { outcome: "check-fields", problems };

    const matches = await matchesOnTrip(tx, tripId, items);
    const isUnseen = matches.some((found, index) =>
      found.some((match) => !entries[index].notSameAs.includes(match.id)),
    );
    if (isUnseen) return { outcome: "duplicates", matches };

    const added = await addUploadItems(tx, { tripId, uploadId: id }, items);
    const { travellers } = await readWhoFacts(tx, tripId);
    for (const [index, { id }] of added.entries()) {
      const { who } = entries[index];
      // If someone has left since, it's added all the same and the trip asks who it's for.
      const on = who ? checkChoice(who, travellers) : null;
      if (on) await saveChoice(tx, tripId, id, on);
    }
    // They've said these aren't the same, so the board shouldn't ask everyone again.
    await dismissMatches(
      tx,
      tripId,
      added.map((item, index) => ({ id: item.id, matches: matches[index].map(({ id }) => id) })),
    );
    await tx
      .update(tripUploads)
      .set({ status: "confirmed", result: null })
      .where(eq(tripUploads.id, id));
    done = { read: open.result?.items.map(toReviewItem) ?? [], added };
    return { outcome: "confirmed" };
  });

  if (done) {
    const { read, added } = done;
    const edited = editedFields(
      read,
      entries.map((entry) => entry.item),
    );
    log.info("upload.confirmed", { read: read.length, added: added.length, edited });
    logItems(
      "item.added",
      added.map(({ item }) => item),
      (index) => ({ item: added[index].id }),
    );
  }
  return result;
}

/**
 * Clears an upload's result for good. One that was confirmed stays confirmed, and one still being
 * read can't be discarded: its Claude calls have to stay counted.
 */
export async function discardUpload(uploader: Uploader, id: string) {
  const discarded = await db
    .update(tripUploads)
    .set({ status: "discarded", result: null })
    .where(and(ownUpload(uploader, id), inArray(tripUploads.status, ["ready", "empty", "failed"])))
    .returning({ id: tripUploads.id });
  if (discarded.length > 0) log.info("upload.discarded");
}

const ownUpload = ({ tripId, secretHash }: Uploader, id: string) =>
  and(
    eq(tripUploads.id, id),
    eq(tripUploads.tripId, tripId),
    eq(tripUploads.secretHash, secretHash),
  );

/** Marks reads that a restart cut off as failed, for one trip or all of them. */
export async function failInterrupted(tripId?: string) {
  const interrupted = await db
    .update(tripUploads)
    .set({ status: "failed", failure: "interrupted" })
    .where(
      and(
        eq(tripUploads.status, "reading"),
        lt(tripUploads.readingUntil, sql`now()`),
        tripId ? eq(tripUploads.tripId, tripId) : undefined,
      ),
    )
    .returning({ upload: tripUploads.id, trip: tripUploads.tripId });
  for (const ids of interrupted) log.warn("upload.interrupted", ids);
}

/** Clears results that nobody confirmed or discarded in time. */
export async function clearOldResults() {
  const expired = await db
    .update(tripUploads)
    .set({ status: "expired", result: null })
    .where(
      and(
        eq(tripUploads.status, "ready"),
        lt(tripUploads.createdAt, sql`now() - make_interval(days => ${KEEP_RESULT_DAYS})`),
      ),
    )
    .returning({ upload: tripUploads.id, trip: tripUploads.tripId });
  for (const ids of expired) log.info("upload.expired", ids);
}
