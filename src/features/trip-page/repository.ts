import { eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { tripPages } from "@/db/schema";
import type { AiUsage } from "@/features/extraction/ai";
import { listTripItems, listTripSecrets } from "@/features/trip-items/repository";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { hider } from "@/features/trip-items/secrets";

import type { Hide } from "./check";
import type { Plan } from "./schema";
import { buildView, type ItemHashes, type TripPageView } from "./view";

/** Off means no Claude calls for pages, and every trip shows its plain timeline. */
export const isPageStepOn = () => process.env.TRIP_PAGE !== "off";

/** Changes must settle for this long before a new plan, so a burst of emails makes one. */
const QUIET_SECONDS = 30;
/** At most this many runs per trip in any 24 hours, whatever starts them and however they end. */
const DAILY_LIMIT = 30;
const LOCK_MINUTES = 5;
/** Minutes to wait after each failure in a row. The last one repeats. */
const RETRY_DELAYS_MINUTES = [1, 5, 30, 360];

/**
 * What each item says to the group, as a hash: every column the page shows or Claude reads. Private
 * columns aren't in it, so filling in a price doesn't rebuild the page. Computed in Postgres so
 * that one query can check every trip, however its items were saved. A column added to the page
 * belongs here too, except who added an item: Claude never reads that, so renaming a traveller
 * needn't rebuild the page.
 */
const itemHashes = sql`
  select i.trip_id, i.id, md5(jsonb_build_array(
    i.category, i.kind, i.title, i.summary, i.location, i.provider, i.details,
    i.starts_local, i.ends_local, i.time_zone, i.end_time_zone,
    (select jsonb_agg(p.name_as_written order by p.position)
       from trip_item_people p where p.item_id = i.id),
    (select jsonb_agg(jsonb_build_array(
              s.airline, s.flight_number,
              s.departure_airport, s.departure_local, s.departure_time_zone,
              s.arrival_airport, s.arrival_local, s.arrival_time_zone) order by s.position)
       from flight_segments s where s.item_id = i.id)
  )::text) as hash
  from trip_items i`;

/** One hash for a trip's items. The ids are in it: the plan points at them. */
const wholeHash = sql`md5(string_agg(id::text || hash, ',' order by id))`;

/** The trip's items with its private values hidden, wherever another booking repeats them. */
export async function listSharedItems(
  tripId: string,
): Promise<{ items: SharedTripItem[]; hide: Hide }> {
  const [items, secrets] = await Promise.all([listTripItems(tripId), listTripSecrets(tripId)]);
  const hide = hider(secrets);
  const text = (value: string | null) => value && hide(value);
  return {
    hide,
    items: items.map((item) => ({
      ...item,
      kind: hide(item.kind),
      title: hide(item.title),
      summary: text(item.summary),
      provider: text(item.provider),
      location: text(item.location),
      duplicateNote: text(item.duplicateNote),
      details: item.details.map(({ label, value }) => ({ label: hide(label), value: hide(value) })),
    })),
  };
}

/** The composed page, or null when the plain timeline should show instead. Never calls Claude. */
export async function getTripPage(
  tripId: string,
  { items, hide }: { items: SharedTripItem[]; hide: Hide },
): Promise<TripPageView | null> {
  if (!isPageStepOn() || items.length === 0) return null;
  // The hashes are read after the items: if one changes in between, its notes are hidden rather
  // than shown beside facts they don't match.
  const [saved, { itemHashes: current }] = await Promise.all([
    readSavedPlan(tripId),
    readItemHashes(tripId),
  ]);
  return saved && buildView(saved, items, current, hide);
}

export async function readSavedPlan(
  tripId: string,
): Promise<{ plan: Plan; itemHashes: ItemHashes } | null> {
  const row = await db.query.tripPages.findFirst({
    columns: { plan: true, itemHashes: true },
    where: eq(tripPages.tripId, tripId),
  });
  return row?.plan && row.itemHashes ? { plan: row.plan, itemHashes: row.itemHashes } : null;
}

export async function readItemHashes(
  tripId: string,
): Promise<{ itemHashes: ItemHashes; itemsHash: string | null }> {
  const { rows } = await db.execute<{ hashes: ItemHashes | null; whole: string | null }>(sql`
    select jsonb_object_agg(id, hash) as hashes, ${wholeHash} as whole
    from (${itemHashes} where i.trip_id = ${tripId}) items`);
  return { itemHashes: rows[0].hashes ?? {}, itemsHash: rows[0].whole };
}

/**
 * Notes every trip whose items aren't as last seen, and since when. Comparing them this way catches
 * any change, wherever it was saved from: an email, an upload, or someone at a SQL prompt.
 */
export async function noteChangedTrips(): Promise<void> {
  await db.execute(sql`
    insert into trip_pages (trip_id, seen_hash, seen_at)
    select current.trip_id, current.hash, now()
    from (select trip_id, ${wholeHash} as hash from (${itemHashes}) items group by trip_id) current
    left join trip_pages page on page.trip_id = current.trip_id
    where page.seen_hash is distinct from current.hash
    on conflict (trip_id) do update
    set seen_hash = excluded.seen_hash, seen_at = now(), attempts = 0, retry_at = null`);
}

const isDue = sql`
  (locked_until is null or locked_until < now())
  and (retry_at is null or retry_at <= now())
  and (case when seen_hash is distinct from items_hash
            then seen_at <= now() - make_interval(secs => ${QUIET_SECONDS})
            else refresh_at <= now() end)
  and exists (select 1 from trip_items where trip_items.trip_id = trip_pages.trip_id)`;

const runsToday = sql`array(select run from unnest(recent_runs) run where run > now() - interval '1 day')`;

export type ClaimedPage = { trip_id: string; attempts: number };

/** Takes the page that has waited longest. The lock keeps a trip to one run at a time. */
export async function claimPage(): Promise<ClaimedPage | undefined> {
  const { rows } = await db.execute<ClaimedPage>(sql`
    update trip_pages
    set locked_until = now() + make_interval(mins => ${LOCK_MINUTES}),
        attempts = attempts + 1,
        recent_runs = ${runsToday} || now()
    where trip_id = (
      select trip_id from trip_pages
      where ${isDue} and cardinality(${runsToday}) < ${DAILY_LIMIT}
      order by seen_at
      for update skip locked
      limit 1
    )
    returning trip_id, attempts`);
  return rows[0];
}

/** Records, once, that a trip is waiting because it has used up its runs. Returns those trips. */
export async function notePagesOverLimit(): Promise<string[]> {
  const message = `Waiting: ${DAILY_LIMIT} runs in the last day`;
  const { rows } = await db.execute<{ trip_id: string }>(sql`
    update trip_pages set error = ${message}
    where ${isDue} and cardinality(${runsToday}) >= ${DAILY_LIMIT}
      and error is distinct from ${message}
    returning trip_id`);
  return rows.map((row) => row.trip_id);
}

export async function savePlan(
  tripId: string,
  page: {
    plan: Plan;
    itemHashes: ItemHashes;
    itemsHash: string;
    refreshAt: Date | null;
    usage: AiUsage;
  },
) {
  const { usage, ...rest } = page;
  await db
    .update(tripPages)
    .set({
      ...rest,
      ...usage,
      generatedAt: new Date(),
      attempts: 0,
      retryAt: null,
      lockedUntil: null,
      error: null,
    })
    .where(eq(tripPages.tripId, tripId));
}

/** Leaves the last good plan in place and tries again later. Returns the wait in minutes. */
export async function recordPageFailure(page: ClaimedPage, message: string): Promise<number> {
  const delay = RETRY_DELAYS_MINUTES[page.attempts - 1] ?? RETRY_DELAYS_MINUTES.at(-1)!;
  await db
    .update(tripPages)
    .set({
      error: message,
      lockedUntil: null,
      retryAt: sql`now() + make_interval(mins => ${delay})`,
    })
    .where(eq(tripPages.tripId, page.trip_id));
  return delay;
}
