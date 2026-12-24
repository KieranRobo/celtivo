import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";

import { Logo } from "@/components/brand/logo";
import { getAiSpend } from "@/features/ai-usage/repository";
import { listInboundEmails } from "@/features/inbound/repository";
import { getTripPage, listSharedItems } from "@/features/trip-page/repository";
import { TripDashboard, TripDashboardSkeleton } from "@/features/trips/components/trip-dashboard";
import { findTripBySlug } from "@/features/trips/repository";
import { AddSomething } from "@/features/uploads/components/add-something";

const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"] });

// The board's dark ground, `ink` in globals.css.
export const viewport: Viewport = { themeColor: "#1c0f3a" };

// One query per request, shared by the metadata and the page.
const getTrip = cache(findTripBySlug);

export async function generateMetadata({ params }: PageProps<"/trip/[slug]">): Promise<Metadata> {
  const trip = await getTrip((await params).slug);
  // Trip boards are private to the group: keep them out of search.
  return { title: trip?.name, robots: { index: false, follow: false } };
}

export default function TripPage({ params }: PageProps<"/trip/[slug]">) {
  return (
    <main
      className={`${bricolage.variable} min-h-screen bg-ink px-2 pb-6 text-neutral-100 sm:px-5 sm:pb-8`}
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
  const trip = await getTrip(slug);
  if (!trip) notFound();
  const [shared, emails, aiSpend] = await Promise.all([
    listSharedItems(trip.id),
    listInboundEmails(trip.id),
    getAiSpend(trip.id),
  ]);
  const page = await getTripPage(trip.id, shared);
  const now = await requestTime();
  return (
    <TripDashboard
      trip={trip}
      items={shared.items}
      page={page}
      now={now}
      emails={emails}
      aiSpend={aiSpend}
      addSomething={<AddSomething slug={trip.slug} />}
    />
  );
}

/** The board leads with what's on now, so it can never be prerendered. */
async function requestTime(): Promise<number> {
  await connection();
  return Date.now();
}
