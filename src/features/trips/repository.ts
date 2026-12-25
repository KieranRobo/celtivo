import { eq } from "drizzle-orm";

import { db } from "@/db";
import { trips } from "@/db/schema";
import { log, tagLog } from "@/lib/log";

import { inboundToken } from "../inbound/address";
import { insertTravellers } from "../travellers/repository";
import type { CreatedTrip, CreateTripInput, Trip } from "./schema";
import { tripSlug } from "./slug";

function toTrip(row: typeof trips.$inferSelect): Trip {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    destination: row.destination ?? undefined,
    roughDates: row.roughDates ?? undefined,
    createdAt: row.createdAt.toISOString(),
    url: `https://celtivo.com/trip/${row.slug}`,
    inviteUrl: `https://celtivo.com/join/${row.slug}`,
  };
}

/**
 * Saves a trip under its name's slug plus a random suffix
 * ("ski-trip-2027-k3x9q"), rolling a new suffix (and inbound token) if either is taken. Its
 * travellers are saved with it.
 */
export async function insertTrip({
  you,
  others,
  ...details
}: CreateTripInput): Promise<CreatedTrip> {
  const trip = await db.transaction(async (tx) => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const [row] = await tx
        .insert(trips)
        .values({ ...details, slug: tripSlug(details.name), inboundToken: inboundToken() })
        .onConflictDoNothing()
        .returning();
      if (!row) continue;
      const [organiser] = await insertTravellers(tx, row, [you, ...others]);
      return { ...toTrip(row), yourId: organiser.id };
    }
    throw new Error(`Couldn't find a free slug for "${details.name}"`);
  });
  tagLog({ trip: trip.id });
  log.info("trip.created", {
    travellers: 1 + others.length,
    has: Object.entries(details).flatMap(([name, value]) => (value ? name : [])),
  });
  return trip;
}

export async function findTripBySlug(slug: string): Promise<Trip | null> {
  const row = await db.query.trips.findFirst({ where: eq(trips.slug, slug) });
  return row ? toTrip(row) : null;
}
