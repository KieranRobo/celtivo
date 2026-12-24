import { eq } from "drizzle-orm";

import { db } from "@/db";
import { trips } from "@/db/schema";
import { logAiCall } from "@/features/ai-usage/repository";
import { listSharedItems } from "@/features/trip-items/repository";

import { claudePageComposer, type ComposePage } from "./claude";
import {
  claimPage,
  isPageStepOn,
  noteChangedTrips,
  notePagesOverLimit,
  readItemHashes,
  readSavedPlan,
  recordPageFailure,
  savePlan,
  type ClaimedPage,
} from "./repository";
import { nextRefresh } from "./schedule";
import { stillTrue } from "./view";

// The background job's page step, started from instrumentation.ts. It looks for trips whose items aren't the ones their page was arranged from, waits for them to settle, and asks Claude for
// a new plan. trip_pages holds its state, so restarts and several instances are safe.

const SCAN_MS = 10_000;
/** Plans take up to half a minute, so a few trips are done at once. */
const AT_ONCE = 3;

/** Starts the step unless it's turned off. Returns a function that stops it. */
export function startPageStep(options: { compose?: ComposePage; scanMs?: number } = {}) {
  if (!isPageStepOn()) {
    console.info("Page step off (TRIP_PAGE=off): trips show the board without notes.");
    return () => {};
  }
  if (!process.env.ANTHROPIC_API_KEY && !options.compose) {
    console.warn("Page step not started: ANTHROPIC_API_KEY is not set.");
    return () => {};
  }
  const compose = options.compose ?? claudePageComposer();
  let stopped = false;
  let running = 0;
  let scanning = false;

  async function work() {
    running++;
    try {
      let page: ClaimedPage | undefined;
      while (!stopped && (page = await claimPage())) await updatePage(page, compose);
    } finally {
      running--;
    }
  }

  async function scan() {
    // Pages still being made don't stop the scan, or a slow one would hold up the rest.
    if (stopped || scanning) return;
    scanning = true;
    try {
      await noteChangedTrips();
      for (const tripId of await notePagesOverLimit()) {
        console.warn(`Trip page ${tripId}: daily limit reached, keeping the last plan`);
      }
      while (running < AT_ONCE) void work().catch(logError);
    } catch (error) {
      logError(error);
    } finally {
      scanning = false;
    }
  }

  const timer = setInterval(() => void scan(), options.scanMs ?? SCAN_MS);
  timer.unref();
  void scan();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

const logError = (error: unknown) => console.error("Page step error", error);

async function updatePage(page: ClaimedPage, compose: ComposePage) {
  const tripId = page.trip_id;
  const started = Date.now();
  try {
    // Before the items: if one changes in between, the plan looks out of date and is made again.
    const { itemHashes, itemsHash } = await readItemHashes(tripId);
    const [{ items, hide }, saved, trip] = await Promise.all([
      listSharedItems(tripId),
      readSavedPlan(tripId),
      db.query.trips.findFirst({
        columns: { name: true, destination: true },
        where: eq(trips.id, tripId),
      }),
    ]);
    if (!trip || !itemsHash || items.length === 0) throw new Error("The trip has no items left");

    const { plan, issues, leftOut, usage } = await compose(
      {
        trip,
        items,
        previous: saved && stillTrue(saved, items, itemHashes),
        now: new Date(),
        hide,
      },
      (used) => logAiCall({ tripId, purpose: "compose_page", usage: used }),
    );
    const refreshAt = nextRefresh(items, new Date());
    await savePlan(tripId, { plan, itemHashes, itemsHash, refreshAt, usage });

    const notes = [...issues, leftOut.length > 0 && `${leftOut.length} item(s) left out`];
    console.info(
      `Trip page ${tripId}: ${plan.blocks.length} blocks for ${items.length} items in ${((Date.now() - started) / 1000).toFixed(1)}s (${usage.inputTokens} in / ${usage.outputTokens} out) ${notes.filter(Boolean).join("; ")}`.trim(),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const minutes = await recordPageFailure(page, message);
    console.warn(
      `Trip page ${tripId} attempt ${page.attempts} failed, trying again in ${minutes} min: ${message}`,
    );
  }
}
