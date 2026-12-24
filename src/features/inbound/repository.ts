import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { inboundEmails, trips } from "@/db/schema";
import { listTripSecrets } from "@/features/trip-items/repository";
import { hideLikelyReferences, hider } from "@/features/trip-items/secrets";

import type { EmailHeaders } from "./headers";
import { NOTIFY_CHANNEL, type InboundEmail, type InboundNotice } from "./schema";

export type StoreOutcome = "stored" | "duplicate" | "unknown-trip";

/**
 * Records an email the Worker has put in storage. "duplicate" means this message is already
 * stored under a different key, so the caller can delete the new copy; a repeat of the same key
 * (a Worker retry after a lost response) counts as "stored".
 */
export async function storeInboundEmail(
  token: string,
  notice: InboundNotice,
  headers: EmailHeaders,
): Promise<StoreOutcome> {
  const trip = await db.query.trips.findFirst({
    columns: { id: true },
    where: eq(trips.inboundToken, token),
  });
  if (!trip) return "unknown-trip";

  const stored = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(inboundEmails)
      .values({
        tripId: trip.id,
        rawKey: notice.key,
        rawSize: notice.rawSize,
        envelopeFrom: notice.from,
        envelopeTo: notice.to,
        headerFrom: headers.fromAddress,
        headerFromName: headers.fromName,
        subject: headers.subject,
        messageId: headers.messageId,
        sentAt: headers.sentAt,
        authResults: headers.authResults,
      })
      .onConflictDoNothing()
      .returning({ id: inboundEmails.id });
    // Wakes the extraction job. Postgres delivers it on commit, so the row is there to claim.
    if (row) await tx.execute(sql`select pg_notify(${NOTIFY_CHANNEL}, ${row.id})`);
    return Boolean(row);
  });
  if (stored) return "stored";

  const sameKey = await db.query.inboundEmails.findFirst({
    columns: { id: true },
    where: eq(inboundEmails.rawKey, notice.key),
  });
  return sameKey ? "stored" : "duplicate";
}

/** The trip's emails, newest first. */
export async function listInboundEmails(tripId: string): Promise<InboundEmail[]> {
  const hide = hider(await listTripSecrets(tripId));
  const rows = await db.query.inboundEmails.findMany({
    columns: {
      id: true,
      subject: true,
      headerFrom: true,
      headerFromName: true,
      envelopeFrom: true,
      receivedAt: true,
      status: true,
      missingParts: true,
    },
    where: eq(inboundEmails.tripId, tripId),
    orderBy: desc(inboundEmails.receivedAt),
    limit: 50,
  });
  return rows.map((row) => ({
    id: row.id,
    subject: row.subject ? hideLikelyReferences(hide(row.subject)) : undefined,
    fromName: row.headerFromName ?? undefined,
    fromAddress: row.headerFrom ?? row.envelopeFrom,
    receivedAt: row.receivedAt.toISOString(),
    status: row.status,
    isIncomplete: row.missingParts.length > 0,
  }));
}

export type RereadOutcome = "queued" | "already-queued" | "not-found";

/**
 * Puts an email back in the extraction job's queue. Its items stay until the new reading
 * replaces them; the calls already made stay in the trip's AI cost.
 */
export async function queueReread(emailId: string): Promise<RereadOutcome> {
  return db.transaction(async (tx) => {
    const [queued] = await tx
      .update(inboundEmails)
      .set({ status: "received", attempts: 0, retryAt: null, lockedUntil: null, error: null })
      .where(
        and(
          eq(inboundEmails.id, emailId),
          inArray(inboundEmails.status, ["extracted", "ignored", "failed"]),
        ),
      )
      .returning({ id: inboundEmails.id });
    if (queued) {
      await tx.execute(sql`select pg_notify(${NOTIFY_CHANNEL}, ${emailId})`);
      return "queued";
    }
    const existing = await tx.query.inboundEmails.findFirst({
      columns: { id: true },
      where: eq(inboundEmails.id, emailId),
    });
    return existing ? "already-queued" : "not-found";
  });
}
