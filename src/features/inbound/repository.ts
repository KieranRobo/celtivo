import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { inboundEmails, travellers, trips } from "@/db/schema";
import { listTripSecrets } from "@/features/trip-items/repository";
import { hideLikelyReferences, hider } from "@/features/trip-items/secrets";
import { log, tagLog } from "@/lib/log";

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
  const recipient = await findRecipient(token);
  if (!recipient) return "unknown-trip";
  tagLog({ trip: recipient.tripId });

  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(inboundEmails)
      .values({
        ...recipient,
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
    return row?.id;
  });
  if (id) {
    log.info("email.received", {
      email: id,
      traveller: recipient.travellerId,
      bytes: notice.rawSize,
    });
    return "stored";
  }

  const sameKey = await db.query.inboundEmails.findFirst({
    columns: { id: true },
    where: eq(inboundEmails.rawKey, notice.key),
  });
  tagLog({ email: sameKey?.id });
  return sameKey ? "stored" : "duplicate";
}

/**
 * Whose address a token belongs to: a traveller's, or the trip's own, which names nobody. Someone
 * taken off the trip can't be written through any more, so that mail bounces.
 */
async function findRecipient(token: string) {
  const traveller = await db.query.travellers.findFirst({
    columns: { id: true, tripId: true },
    where: and(eq(travellers.inboundToken, token), isNull(travellers.removedAt)),
  });
  if (traveller) return { tripId: traveller.tripId, travellerId: traveller.id };
  const trip = await db.query.trips.findFirst({
    columns: { id: true },
    where: eq(trips.inboundToken, token),
  });
  return trip && { tripId: trip.id, travellerId: null };
}

/** The trip's emails, newest first. */
export async function listInboundEmails(tripId: string): Promise<InboundEmail[]> {
  const hide = hider(await listTripSecrets(tripId));
  const rows = await db
    .select({
      id: inboundEmails.id,
      subject: inboundEmails.subject,
      headerFrom: inboundEmails.headerFrom,
      headerFromName: inboundEmails.headerFromName,
      envelopeFrom: inboundEmails.envelopeFrom,
      receivedAt: inboundEmails.receivedAt,
      status: inboundEmails.status,
      missingParts: inboundEmails.missingParts,
      addedBy: travellers.name,
    })
    .from(inboundEmails)
    .leftJoin(travellers, eq(travellers.id, inboundEmails.travellerId))
    .where(eq(inboundEmails.tripId, tripId))
    .orderBy(desc(inboundEmails.receivedAt))
    .limit(50);
  return rows.map((row) => ({
    id: row.id,
    subject: row.subject ? hideLikelyReferences(hide(row.subject)) : undefined,
    fromName: row.headerFromName ?? undefined,
    fromAddress: row.headerFrom ?? row.envelopeFrom,
    addedBy: row.addedBy,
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
