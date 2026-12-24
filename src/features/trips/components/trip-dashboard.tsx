import type { ReactNode } from "react";

import { AiCostLine } from "@/features/ai-usage/components/ai-cost-line";
import type { AiSpend } from "@/features/ai-usage/schema";
import { InboundEmailList } from "@/features/inbound/components/inbound-email-list";
import type { InboundEmail } from "@/features/inbound/schema";
import { TripBoard } from "@/features/trip-board/components/trip-board";
import { TripDay } from "@/features/trip-board/components/trip-day";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { TravellerList } from "@/features/travellers/components/traveller-list";
import { TravellerProvider } from "@/features/travellers/components/traveller-provider";
import { YouLine } from "@/features/travellers/components/you-line";
import { YourAddress } from "@/features/travellers/components/your-address";
import type { Traveller } from "@/features/travellers/schema";
import { WorkLine } from "@/features/trip-live/components/live-trip";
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
  now,
  emails,
  aiSpend,
  addSomething,
}: {
  trip: Trip;
  travellers: Traveller[];
  items: SharedTripItem[];
  /** What Claude noticed about the items. Null when it hasn't looked, or is switched off. */
  page?: TripPageView | null;
  /** The time of the request, in milliseconds: the board leads with what's on now. */
  now: number;
  emails: InboundEmail[];
  aiSpend: AiSpend;
  /** The upload button. A slot, because it needs the browser and the API. */
  addSomething?: ReactNode;
}) {
  const details = [
    { label: "Where to", value: trip.destination },
    { label: "Rough dates", value: trip.roughDates },
  ];

  return (
    <div className="font-board">
      <TravellerProvider slug={trip.slug} travellers={travellers}>
        <header className="flex flex-wrap items-center gap-2 px-2 pt-3.5 pb-3 sm:px-3 sm:pt-5">
          <div className="mr-auto min-w-0 flex-[1_1_100px]">
            <h1
              data-live="name"
              className="m-0 text-[20px] leading-[1.2] font-bold tracking-normal break-words"
            >
              {trip.name}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 text-[14px] leading-[1.35]">
              <TripDay items={items} now={now} />
              <YouLine />
            </div>
          </div>
          <a
            href="#share"
            className="inline-flex min-h-11 items-center rounded-full bg-ink-raised px-4 text-[16px] font-bold text-neutral-100 no-underline hover:text-neutral-100 hover:opacity-90 focus-visible:outline-neutral-100"
          >
            Share
          </a>
          {addSomething}
        </header>

        <TripBoard items={items} page={page} now={now} />

        <div className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2 font-sans lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]">
          <section
            aria-label="About this trip"
            className="rounded-[30px] bg-neutral-100 px-[clamp(20px,3vw,40px)] pt-7 pb-8 text-neutral-900"
          >
            <p className="m-0 mb-3 text-xs text-neutral-700 tabular-nums">
              Created {createdDate.format(new Date(trip.createdAt))}
            </p>
            <dl
              data-live="details"
              className="m-0 grid gap-px overflow-hidden rounded-control border border-neutral-300 bg-neutral-300 sm:grid-cols-2"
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
            <InboundEmailList emails={emails} />
            <AiCostLine spend={aiSpend} />
          </section>

          <aside
            id="share"
            data-live="share"
            className="rounded-[30px] bg-section bg-[radial-gradient(600px_300px_at_90%_-10%,var(--color-section-glow),transparent_66%)] px-[clamp(24px,3vw,40px)] py-8"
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
              Flights, stays, tickets: forward the confirmation email to this address and it lands
              on the trip.
            </p>
            <YourAddress />
          </aside>
        </div>
        <WorkLine />
      </TravellerProvider>
    </div>
  );
}

export function TripDashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading trip">
      <div className="flex h-[78px] items-center px-3">
        <div className="h-6 w-44 animate-pulse rounded-md bg-ink-raised" />
      </div>
      <div className="grid gap-2 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="h-[380px] animate-pulse rounded-[30px] bg-ink-raised lg:h-[540px]" />
        <div className="h-[170px] animate-pulse rounded-[30px] bg-ink-raised lg:h-auto" />
      </div>
    </div>
  );
}
