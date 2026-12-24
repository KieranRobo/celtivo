import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";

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
    <main className="min-h-screen bg-neutral-200 px-4 py-10 sm:px-7 sm:py-16">
      <div className="mx-auto max-w-[1240px] overflow-hidden rounded-lg border border-neutral-300 bg-neutral-100 shadow-card-lg">
        <header className="flex items-center border-b border-neutral-300 px-6 py-3.5">
          <Logo size="sm" />
        </header>
        <Suspense fallback={<TripDashboardSkeleton />}>
          {params.then(({ slug }) => (
            <Trip slug={slug} />
          ))}
        </Suspense>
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
  return (
    <LiveTrip slug={trip.slug} rendered={status}>
      <TripDashboard
        trip={trip}
        travellers={travellers}
        items={shared.items}
        page={page}
        emails={emails}
        aiSpend={aiSpend}
        addSomething={<AddSomething slug={trip.slug} />}
      />
    </LiveTrip>
  );
}
