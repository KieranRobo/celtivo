import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";

import { Logo } from "@/components/brand/logo";
import { getAiSpend } from "@/features/ai-usage/repository";
import { listInboundEmails } from "@/features/inbound/repository";
import { cookieFor } from "@/features/travellers/cookie";
import { listTravellers } from "@/features/travellers/repository";
import { TripChat } from "@/features/trip-chat/components/trip-chat";
import { isChatOn } from "@/features/trip-chat/http";
import { listSharedItems } from "@/features/trip-items/repository";
import { LiveTrip } from "@/features/trip-live/components/live-trip";
import { getTripStatus } from "@/features/trip-live/repository";
import { TripDashboard, TripDashboardSkeleton } from "@/features/trips/components/trip-dashboard";
import { findTripBySlug } from "@/features/trips/repository";
import { AddSomething } from "@/features/uploads/components/add-something";
import { listKnownNames } from "@/features/whos-on/store";
import { log } from "@/lib/log";

// Once per request, shared by the metadata and the page. The status comes before anything else is read:
// if the trip changes in between, the page looks out of date and is refreshed, rather than staying wrong.
const getTrip = cache(async (slug: string) => {
  const status = await getTripStatus(slug);
  const trip = status && (await findTripBySlug(slug));
  return trip && { trip, status };
});

export async function generateMetadata({ params }: PageProps<"/trip/[slug]">): Promise<Metadata> {
  const found = await getTrip((await params).slug);
  // Trip boards are private to the group: keep them out of search.
  return { title: found?.trip.name, robots: { index: false, follow: false } };
}

export default function TripPage({ params }: PageProps<"/trip/[slug]">) {
  return (
    <main className="page-ground pb-6 sm:pb-8">
      <Suspense fallback={<TripDashboardSkeleton />}>
        {params.then(({ slug }) => (
          <Trip slug={slug} />
        ))}
      </Suspense>
      <footer className="flex justify-center pt-8">
        <Logo />
      </footer>
    </main>
  );
}

async function Trip({ slug }: { slug: string }) {
  const found = await getTrip(slug);
  if (!found) notFound();
  const { trip, status } = found;
  const [travellers, items, emails, aiSpend, known, cookieStore] = await Promise.all([
    listTravellers(trip),
    listSharedItems(trip.id),
    listInboundEmails(trip.id),
    getAiSpend(trip.id),
    listKnownNames(trip.id),
    cookies(),
  ]);
  const now = await requestTime();
  log.info("page.viewed", {
    trip: trip.id,
    travellers: travellers.length,
    items: items.length,
    to_check: items.filter((item) => item.needsCheck).length,
    emails: emails.length,
  });
  return (
    <LiveTrip slug={trip.slug} rendered={status}>
      <TripDashboard
        trip={trip}
        travellers={travellers}
        items={items}
        now={now}
        emails={emails}
        aiSpend={aiSpend}
        youId={cookieStore.get(cookieFor(trip.slug))?.value}
        addSomething={<AddSomething slug={trip.slug} known={known} />}
        chat={isChatOn() && <TripChat hasPlans={items.length > 0} />}
      />
    </LiveTrip>
  );
}

/** The board leads with what's on now, so it can never be prerendered. */
async function requestTime(): Promise<number> {
  await connection();
  return Date.now();
}
