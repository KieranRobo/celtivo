import Anthropic from "@anthropic-ai/sdk";
import { eq, sql } from "drizzle-orm";
import type { PoolClient } from "pg";

import { db, pool } from "@/db";
import { inboundEmails, trips } from "@/db/schema";
import { countRecentAiCalls, logAiCall } from "@/features/ai-usage/repository";
import { NOTIFY_CHANNEL } from "@/features/inbound/schema";
import {
  isR2Configured,
  rawEmailStore,
  RawEmailMissing,
  type RawEmailStore,
} from "@/features/inbound/storage";
import { replaceEmailItems } from "@/features/trip-items/repository";
import { startPageStep } from "@/features/trip-page/job";

import { PermanentExtractionError } from "./ai";
import { parseEmail } from "./email";
import { claudeItemReader, type ReadItems } from "./items/claude";
import { extractItems } from "./items/extract";

// The extraction job runs inside the app server (started from src/instrumentation.ts). The
// inbound_emails table is its queue: POST /api/inbound/email inserts a "received" row and
// sends NOTIFY_CHANNEL, which wakes the job at once; a poll every minute catches anything
// missed while the server was down, and picks up retries when they're due.

const POLL_MS = 60_000;
const LOCK_MINUTES = 5;
/** Minutes to wait before each retry; one more failure after the last marks it failed. */
const RETRY_DELAYS_MINUTES = [1, 5, 30];
const DEFAULT_DAILY_AI_CAP = 50;

type Claimed = { id: string; trip_id: string; raw_key: string; attempts: number };

export type JobOptions = { store?: RawEmailStore; read?: ReadItems; pollMs?: number };

/** The trip's daily cap is used up, so the email has to wait. */
class AiDeferred extends Error {}

/** Starts the job unless it's missing configuration. Returns a function that stops it. */
export function startExtractionJob(options: JobOptions = {}): () => void {
  if (!process.env.ANTHROPIC_API_KEY && !options.read) {
    console.warn("Extraction job not started: ANTHROPIC_API_KEY is not set.");
    return () => {};
  }
  if (process.env.NODE_ENV === "production" && !isR2Configured() && !options.store) {
    console.warn(
      "Extraction job not started: R2_ENDPOINT / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY are not set.",
    );
    return () => {};
  }

  const store = options.store ?? rawEmailStore();
  const read = options.read ?? claudeItemReader();
  let stopped = false;
  let running = false;
  let again = false;
  let listener: PoolClient | undefined;

  async function drain() {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        let claimed: Claimed | undefined;
        while (!stopped && (claimed = await claimNext())) await processEmail(claimed, store, read);
      } while (again && !stopped);
    } catch (error) {
      console.error("Extraction job error", error);
    } finally {
      running = false;
    }
  }

  async function listen() {
    try {
      listener = await pool.connect();
      listener.on("notification", () => void drain());
      listener.on("error", (error) => {
        console.error("Extraction job lost its LISTEN connection", error);
        listener?.release(true);
        listener = undefined;
        if (!stopped) setTimeout(listen, 5_000);
      });
      await listener.query(`listen ${NOTIFY_CHANNEL}`);
    } catch (error) {
      console.error("Extraction job couldn't LISTEN; relying on polling", error);
      listener?.release(true);
      listener = undefined;
      if (!stopped) setTimeout(listen, POLL_MS);
    }
  }

  const poll = setInterval(() => void drain(), options.pollMs ?? POLL_MS);
  poll.unref();
  void listen();
  void drain();
  // Runs beside the emails, so neither waits for the other.
  const stopPageStep = startPageStep();
  console.info(`Extraction job started (model ${process.env.EXTRACTION_MODEL || "default"}).`);

  return () => {
    stopped = true;
    clearInterval(poll);
    stopPageStep();
    listener?.release(true);
  };
}

/**
 * Takes the oldest email that's due, or one whose previous run died mid-way (its lock
 * expired). SKIP LOCKED lets several server instances share the queue safely.
 */
async function claimNext(): Promise<Claimed | undefined> {
  const result = await db.execute<Claimed>(sql`
    update inbound_emails
    set status = 'extracting',
        attempts = attempts + 1,
        locked_until = now() + make_interval(mins => ${LOCK_MINUTES})
    where id = (
      select id from inbound_emails
      where (status = 'received' and (retry_at is null or retry_at <= now()))
         or (status = 'extracting' and locked_until < now())
      order by received_at
      for update skip locked
      limit 1
    )
    returning id, trip_id, raw_key, attempts`);
  return result.rows[0];
}

async function processEmail(email: Claimed, store: RawEmailStore, read: ReadItems) {
  const context = { tripId: email.trip_id, emailId: email.id };
  try {
    const source = {
      type: "email" as const,
      email: await parseEmail(await store.read(email.raw_key)),
    };
    if (!(await underDailyCap(email.trip_id))) throw new AiDeferred();

    // The destination settles the time zone when an email never names its town.
    const trip = await db.query.trips.findFirst({
      columns: { destination: true },
      where: eq(trips.id, email.trip_id),
    });
    const { items, missing, usage, calls } = await extractItems(source, {
      read,
      trip: { destination: trip?.destination ?? undefined },
      onCall: (usage) => logAiCall({ ...context, purpose: "read_email", usage }),
    });

    const { added, matched } = await db.transaction(async (tx) => {
      const saved = await replaceEmailItems(tx, context, items);
      await tx
        .update(inboundEmails)
        .set({
          status: items.length > 0 ? "extracted" : "ignored",
          processedAt: new Date(),
          lockedUntil: null,
          retryAt: null,
          error: null,
          extractionPath: "ai",
          missingParts: missing,
          ...usage,
        })
        .where(eq(inboundEmails.id, email.id));
      return saved;
    });

    console.info(
      `Email ${email.id}: ${added} added, ${matched} already on the trip, ${missing.length} incomplete (${usage.model}, ${calls} call(s), ${usage.inputTokens} in / ${usage.outputTokens} out)`,
    );
  } catch (error) {
    await recordFailure(email, error);
  }
}

async function recordFailure(email: Claimed, error: unknown) {
  if (error instanceof AiDeferred) {
    // Not the email's fault: try again in an hour without spending an attempt.
    await reschedule(email.id, 60, sql`${inboundEmails.attempts} - 1`, null);
    return;
  }

  const message = error instanceof Error ? error.message : String(error);
  const permanent =
    error instanceof PermanentExtractionError ||
    error instanceof RawEmailMissing ||
    error instanceof Anthropic.BadRequestError;
  const delay = RETRY_DELAYS_MINUTES[email.attempts - 1];

  if (permanent || delay === undefined) {
    console.error(`Email ${email.id} failed after ${email.attempts} attempt(s): ${message}`);
    await db
      .update(inboundEmails)
      .set({ status: "failed", error: message, processedAt: new Date(), lockedUntil: null })
      .where(eq(inboundEmails.id, email.id));
  } else {
    console.warn(
      `Email ${email.id} attempt ${email.attempts} failed, retrying in ${delay} min: ${message}`,
    );
    await reschedule(email.id, delay, sql`${inboundEmails.attempts}`, message);
  }
}

async function reschedule(
  id: string,
  minutes: number,
  attempts: ReturnType<typeof sql>,
  error: string | null,
) {
  await db
    .update(inboundEmails)
    .set({
      status: "received",
      attempts,
      error,
      lockedUntil: null,
      retryAt: sql`now() + make_interval(mins => ${minutes})`,
    })
    .where(eq(inboundEmails.id, id));
}

/**
 * At most EXTRACTION_DAILY_AI_CAP Claude calls per trip in any 24 hours, counting retries,
 * re-reads and failures. Checked once per email, so an email's own second try can go one over.
 */
async function underDailyCap(tripId: string): Promise<boolean> {
  const cap = Number(process.env.EXTRACTION_DAILY_AI_CAP) || DEFAULT_DAILY_AI_CAP;
  return (await countRecentAiCalls(tripId, "read_email")) < cap;
}
