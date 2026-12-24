import { sql } from "drizzle-orm";

import { db } from "@/db";
import { isPageStepOn } from "@/features/trip-page/repository";

import type { TripStatus } from "./schema";

/** Work that hasn't started by then is stuck, for instance because the job is off. */
const STUCK_AFTER_MINUTES = 5;

/**
 * The fingerprint of everything on a trip's page, and whether more is on its way. One query, which
 * every open page runs every few seconds.
 *
 * Whatever the page shows belongs in here, or open pages won't notice it changing. Rows that are only
 * written when something visible changes go in by id and xmin, the transaction that last wrote them,
 * so no reference or door code is hashed. inbound_emails and trip_pages also hold job state, so theirs
 * go in by column. Raw email keys are random and never shown, which keeps anyone from testing guesses
 * at a subject's hidden reference against the hash.
 *
 * Pending uploads aren't in it: the group can't see them. What reading one cost is, as on the page.
 */
export async function getTripStatus(slug: string): Promise<TripStatus | null> {
  const isPageOn = isPageStepOn();
  const { rows } = await db.execute<{
    fingerprint: string;
    reading: number;
    is_arranging: boolean;
  }>(sql`
    select
      encode(sha256(convert_to(jsonb_build_array(
        t.id, t.xmin::text,
        (select jsonb_agg(jsonb_build_array(m.id, m.xmin::text) order by m.id)
           from travellers m where m.trip_id = t.id),
        (select jsonb_agg(jsonb_build_array(i.id, i.xmin::text) order by i.id)
           from trip_items i where i.trip_id = t.id),
        (select jsonb_agg(jsonb_build_array(p.id, p.xmin::text) order by p.id)
           from trip_item_people p join trip_items i on i.id = p.item_id where i.trip_id = t.id),
        (select jsonb_agg(jsonb_build_array(s.id, s.xmin::text) order by s.id)
           from flight_segments s join trip_items i on i.id = s.item_id where i.trip_id = t.id),
        (select jsonb_agg(jsonb_build_array(
                  e.id, e.raw_key, e.subject, e.header_from, e.header_from_name, e.envelope_from,
                  e.received_at, e.missing_parts,
                  case when e.status = 'extracting' then 'received' else e.status end
                ) order by e.received_at desc, e.id)
           from inbound_emails e where e.trip_id = t.id),
        (select jsonb_build_array(
                  sum(c.cost_usd), count(distinct c.email_id), count(distinct c.upload_id),
                  array_agg(distinct c.model) filter (where c.cost_usd is null))
           from ai_calls c where c.trip_id = t.id),
        ${isPageOn}::boolean, page.plan, page.item_hashes
      )::text, 'UTF8')), 'hex') as fingerprint,
      (select count(*) from inbound_emails e
         where e.trip_id = t.id
           and ((e.status = 'extracting' and e.locked_until > now())
             or (e.status = 'received' and e.retry_at is null
                 and e.received_at > now() - make_interval(mins => ${STUCK_AFTER_MINUTES})))
      )::int as reading,
      coalesce(${isPageOn}::boolean and (
        page.locked_until > now()
        or (page.seen_hash is distinct from page.items_hash and page.retry_at is null
            and page.seen_at > now() - make_interval(mins => ${STUCK_AFTER_MINUTES}))
      ), false) as is_arranging
    from trips t
    left join trip_pages page on page.trip_id = t.id
    where t.slug = ${slug}`);
  const row = rows.at(0);
  return row
    ? { fingerprint: row.fingerprint, reading: row.reading, isArranging: row.is_arranging }
    : null;
}
