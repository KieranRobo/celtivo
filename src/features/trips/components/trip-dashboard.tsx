import type { ReactNode } from "react";

import { AiCostLine } from "@/features/ai-usage/components/ai-cost-line";
import type { AiSpend } from "@/features/ai-usage/schema";
import { InboundEmailList } from "@/features/inbound/components/inbound-email-list";
import type { InboundEmail } from "@/features/inbound/schema";
import { TripTimeline } from "@/features/trip-items/components/trip-timeline";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { TravellerCount } from "@/features/travellers/components/traveller-count";
import { TravellerList } from "@/features/travellers/components/traveller-list";
import { TravellerProvider } from "@/features/travellers/components/traveller-provider";
import { YouLine } from "@/features/travellers/components/you-line";
import { YourAddress } from "@/features/travellers/components/your-address";
import type { Traveller } from "@/features/travellers/schema";
import { WorkLine } from "@/features/trip-live/components/live-trip";
import { ComposedPage } from "@/features/trip-page/components/composed-page";
import type { TripPageView } from "@/features/trip-page/view";
import { cn } from "@/lib/utils";

import type { Trip } from "../schema";
import { CopyLink } from "./copy-link";

const createdDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** The trip's home: what the organiser told us, and what's been added to it. */
export function TripDashboard({
  trip,
  travellers,
  items,
  page = null,
  emails,
  aiSpend,
  addSomething,
}: {
  trip: Trip;
  travellers: Traveller[];
  items: SharedTripItem[];
  /** How the items are arranged. Null shows the plain timeline. */
  page?: TripPageView | null;
  emails: InboundEmail[];
  aiSpend: AiSpend;
  /** The upload button. A slot, because it needs the browser and the API. */
  addSomething?: ReactNode;
}) {
  const details = [
    { label: "Where to", value: trip.destination },
    { label: "Rough dates", value: trip.roughDates },
    { label: "Who's going", value: <TravellerCount /> },
  ];

  return (
    <TravellerProvider slug={trip.slug} travellers={travellers}>
      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]">
        <section className="px-[clamp(28px,4vw,56px)] pt-11 pb-12">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-4">
            <p className="m-0 flex flex-wrap gap-x-3 text-xs text-neutral-600 tabular-nums">
              <span>Created {createdDate.format(new Date(trip.createdAt))}</span>
              <WorkLine />
            </p>
            <YouLine />
          </div>
          <h1
            data-live="name"
            className="m-0 mb-8 text-[32px] leading-[1.14] tracking-[-0.018em] break-words text-neutral-900"
          >
            {trip.name}
          </h1>

          <dl
            data-live="details"
            className="m-0 grid gap-px overflow-hidden rounded-control border border-neutral-300 bg-neutral-300 sm:grid-cols-3"
          >
            {details.map((detail) => (
              <div key={detail.label} className="min-w-0 bg-neutral-100 px-4 py-3.5">
                <dt className="mb-1 text-xs text-neutral-600">{detail.label}</dt>
                <dd
                  className={cn(
                    "m-0 text-[15px] break-words",
                    detail.value ? "text-neutral-900" : "text-neutral-500",
                  )}
                >
                  {detail.value || "Not set yet"}
                </dd>
              </div>
            ))}
          </dl>

          <TravellerList />
          {addSomething}
          {page ? <ComposedPage page={page} /> : <TripTimeline items={items} />}
          <InboundEmailList emails={emails} />
          <AiCostLine spend={aiSpend} />
        </section>

        <aside
          data-live="share"
          className="bg-section bg-[radial-gradient(600px_300px_at_90%_-10%,var(--color-section-glow),transparent_66%)] px-[clamp(24px,3vw,40px)] pt-11 pb-12"
        >
          <h2 className="mb-3 block font-sans text-[11px] font-normal tracking-[0.1em] text-accent-300 uppercase">
            Share the trip
          </h2>
          <p className="m-0 mb-5 text-[13px] leading-5 text-[color-mix(in_srgb,var(--color-neutral-100)_74%,transparent)]">
            Drop this link in the group chat so everyone lands on this page.
          </p>
          <CopyLink url={trip.url} />

          <h2 className="mt-9 mb-3 block font-sans text-[11px] font-normal tracking-[0.1em] text-accent-300 uppercase">
            Forward your bookings
          </h2>
          <p className="m-0 mb-5 text-[13px] leading-5 text-[color-mix(in_srgb,var(--color-neutral-100)_74%,transparent)]">
            Flights, stays, tickets: forward the confirmation email to this address and it lands on
            the trip.
          </p>
          <YourAddress />
        </aside>
      </div>
    </TravellerProvider>
  );
}

export function TripDashboardSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading trip"
      className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]"
    >
      <div className="px-[clamp(28px,4vw,56px)] pt-11 pb-12">
        <div className="mb-3.5 h-3 w-28 animate-pulse rounded-sm bg-neutral-200" />
        <div className="mb-8 h-9 w-2/3 animate-pulse rounded-md bg-neutral-200" />
        <div className="h-[70px] animate-pulse rounded-control bg-neutral-200" />
      </div>
      <div className="min-h-[200px] bg-section" />
    </div>
  );
}
