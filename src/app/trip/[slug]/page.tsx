import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";

import { boardFont } from "@/components/brand/board-font";
import { Logo } from "@/components/brand/logo";
import { getAiSpend } from "@/features/ai-usage/repository";
import { listInboundEmails } from "@/features/inbound/repository";
import { listTravellers } from "@/features/travellers/repository";
import { LiveTrip } from "@/features/trip-live/components/live-trip";
import { getTripStatus } from "@/features/trip-live/repository";
import { getTripPage, listSharedItems } from "@/features/trip-page/repository";
import { TripDashboard, TripDashboardSkeleton } from "@/features/trips/components/trip-dashboard";
import { findTripBySlug } from "@/features/trips/repository";
import { AddSomething } from "@/features/uploads/components/add-something";
import { log } from "@/lib/log";

// The board's dark ground, `ink` in globals.css.
export const viewport: Viewport = { themeColor: "#1c0f3a" };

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
    <main
      className={`${boardFont.variable} min-h-screen bg-ink px-2 pb-6 text-neutral-100 sm:px-5 sm:pb-8`}
    >
      <div className="mx-auto max-w-[1400px]">
        <Suspense fallback={<TripDashboardSkeleton />}>
          {params.then(({ slug }) => (
            <Trip slug={slug} />
          ))}
        </Suspense>
        <footer className="flex justify-center pt-8">
          <Logo size="sm" className="text-neutral-100 hover:text-neutral-100" />
        </footer>
      </div>
    </main>
  );
}

async function Trip({ slug }: { slug: string }) {
  const found = await getTrip(slug);
  if (!found) notFound();
  const { trip, status } = found;
  const [travellers, shared, emails, aiSpend] = await Promise.all([
    listTravellers(trip),
    listSharedItems(trip.id),
    listInboundEmails(trip.id),
    getAiSpend(trip.id),
  ]);
  const page = await getTripPage(trip.id, shared);
  const now = await requestTime();
  log.info("page.viewed", {
    trip: trip.id,
    travellers: travellers.length,
    items: shared.items.length,
    to_check: shared.items.filter((item) => item.needsCheck).length,
    emails: emails.length,
  });
  return (
    <LiveTrip slug={trip.slug} rendered={status}>
      <TripDashboard
        trip={trip}
        travellers={travellers}
        items={shared.items}
        page={page}
        now={now}
        emails={emails}
        aiSpend={aiSpend}
        addSomething={<AddSomething slug={trip.slug} />}
      />
    </LiveTrip>
  );
}

/** The board leads with what's on now, so it can never be prerendered. */
async function requestTime(): Promise<number> {
  await connection();
  return Date.now();
}
