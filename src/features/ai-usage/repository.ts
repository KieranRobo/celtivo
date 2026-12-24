import { and, count, eq, gt, sql } from "drizzle-orm";

import { db } from "@/db";
import { aiCalls } from "@/db/schema";
import type { AiUsage } from "@/features/extraction/ai";
import { costInDollars } from "@/features/extraction/cost";

import type { AiCallPurpose, AiSpend } from "./schema";

/**
 * Records one Claude call at today's price. Call it as soon as the tokens are known and outside
 * any transaction, so a failure later on can't undo it.
 */
export async function logAiCall(call: {
  tripId: string;
  /** Only for calls that read an email. */
  emailId?: string;
  purpose: AiCallPurpose;
  usage: AiUsage;
}) {
  const { usage, ...rest } = call;
  const cost = costInDollars(usage);
  await db.insert(aiCalls).values({ ...rest, ...usage, costUsd: cost?.toFixed(9) });
}

/** How many calls the trip has made for a purpose in the last 24 hours. */
export async function countRecentAiCalls(tripId: string, purpose: AiCallPurpose): Promise<number> {
  const [{ calls }] = await db
    .select({ calls: count() })
    .from(aiCalls)
    .where(
      and(
        eq(aiCalls.tripId, tripId),
        eq(aiCalls.purpose, purpose),
        gt(aiCalls.createdAt, sql`now() - interval '1 day'`),
      ),
    );
  return calls;
}

export async function getAiSpend(tripId: string): Promise<AiSpend> {
  const [row] = await db
    .select({
      dollars: sql<string>`coalesce(sum(${aiCalls.costUsd}), 0)`,
      emailsRead: sql<number>`count(distinct ${aiCalls.emailId})`.mapWith(Number),
      unpricedModels: sql<
        string[]
      >`coalesce(array_agg(distinct ${aiCalls.model}) filter (where ${aiCalls.costUsd} is null), '{}')`,
    })
    .from(aiCalls)
    .where(eq(aiCalls.tripId, tripId));
  return { ...row, dollars: Number(row.dollars) };
}
