import { eq, sql } from "drizzle-orm";

import { db, type Transaction } from "@/db";
import { aiCalls, inboundEmails, trips, tripUploads } from "@/db/schema";
import { MAX_CALLS_PER_READ, type AiUsage } from "@/features/extraction/ai";
import { costInDollars } from "@/features/extraction/cost";

import type { AiCallPurpose, AiSpend } from "./schema";

const DEFAULT_DAILY_AI_CAP = 50;

/**
 * Records one Claude call at today's price. Call it as soon as the tokens are known and outside
 * any transaction, so a failure later on can't undo it.
 */
export async function logAiCall(call: {
  tripId: string;
  emailId?: string;
  uploadId?: string;
  purpose: AiCallPurpose;
  usage: AiUsage;
}) {
  const { usage, ...rest } = call;
  const cost = costInDollars(usage);
  await db.insert(aiCalls).values({ ...rest, ...usage, costUsd: cost?.toFixed(9) });
}

/**
 * How many more Claude calls the trip may make now: EXTRACTION_DAILY_AI_CAP in any 24 hours, less
 * the calls made, counting retries, re-reads and failures, and those that emails and uploads being
 * read at this moment may still make. A cut-off upload counts in full: its call may have been paid
 * for without us hearing back. Reads made at once can't all take the last call, because this
 * locks the trip until the transaction ends: mark the read as started before then.
 */
export async function aiCallsLeft(
  tx: Transaction,
  tripId: string,
  /** The email about to be read, which is already marked as being read. */
  emailId: string | null = null,
): Promise<number> {
  await lockTrip(tx, tripId);
  const { rows } = await tx.execute<{ used: number }>(sql`
    select (
      (select count(*) from ${aiCalls} where trip_id = ${tripId}
         and purpose in ('read_email', 'read_upload') and created_at > now() - interval '1 day')
      + (select coalesce(sum(greatest(u.calls_reserved
           - (select count(*) from ${aiCalls} where upload_id = u.id), 0)), 0)
         from ${tripUploads} u
         where u.trip_id = ${tripId} and u.created_at > now() - interval '1 day'
           and (u.status = 'reading' or u.failure in ('timeout', 'interrupted')))
      + ${MAX_CALLS_PER_READ}::int * (select count(*) from ${inboundEmails}
         where trip_id = ${tripId} and status = 'extracting' and locked_until > now()
           and id is distinct from ${emailId}::uuid)
    )::int as used`);
  const cap = Number(process.env.EXTRACTION_DAILY_AI_CAP) || DEFAULT_DAILY_AI_CAP;
  return Math.max(cap - rows[0].used, 0);
}

/** How many Claude calls the trip's chat has made in the last 24 hours. They have a cap of their own. */
export async function chatCallsToday(tripId: string): Promise<number> {
  const { rows } = await db.execute<{ used: number }>(sql`
    select count(*)::int as used from ${aiCalls}
    where trip_id = ${tripId} and purpose = 'chat' and created_at > now() - interval '1 day'`);
  return rows[0].used;
}

/** Makes changes to one trip wait their turn until the transaction ends. */
export async function lockTrip(tx: Transaction, tripId: string) {
  await tx.execute(sql`select 1 from ${trips} where ${trips.id} = ${tripId} for no key update`);
}

export async function getAiSpend(tripId: string): Promise<AiSpend> {
  const [row] = await db
    .select({
      dollars: sql<string>`coalesce(sum(${aiCalls.costUsd}), 0)`,
      emailsRead: sql<number>`count(distinct ${aiCalls.emailId})`.mapWith(Number),
      uploadsRead: sql<number>`count(distinct ${aiCalls.uploadId})`.mapWith(Number),
      chatCalls: sql<number>`count(*) filter (where ${aiCalls.purpose} = 'chat')`.mapWith(Number),
      unpricedModels: sql<
        string[]
      >`coalesce(array_agg(distinct ${aiCalls.model}) filter (where ${aiCalls.costUsd} is null), '{}')`,
    })
    .from(aiCalls)
    .where(eq(aiCalls.tripId, tripId));
  return { ...row, dollars: Number(row.dollars) };
}
