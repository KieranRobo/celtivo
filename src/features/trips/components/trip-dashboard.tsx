import type { ReactNode } from "react";

import { CopyButton } from "@/components/ui/copy-button";
import { AiCostLine } from "@/features/ai-usage/components/ai-cost-line";
import type { AiSpend } from "@/features/ai-usage/schema";
import { InboundEmailList } from "@/features/inbound/components/inbound-email-list";
import type { InboundEmail } from "@/features/inbound/schema";
import { ItemEditor } from "@/features/item-editing/components/item-editor";
import { YourBoard } from "@/features/trip-board/components/your-board";
import { TripDay } from "@/features/trip-board/components/trip-day";
import { airportNames } from "@/features/trip-items/airports";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { TravellerList } from "@/features/travellers/components/traveller-list";
import { TravellerProvider } from "@/features/travellers/components/traveller-provider";
import { YouLine } from "@/features/travellers/components/you-line";
import { YourAddress } from "@/features/travellers/components/your-address";
import type { Traveller } from "@/features/travellers/schema";
import { WorkLine } from "@/features/trip-live/components/live-trip";
import { cn } from "@/lib/utils";

import { aboutTrip } from "../about";
import type { Trip } from "../schema";
import { FirstSteps } from "./first-steps";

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
  now,
  emails,
  aiSpend,
  youId,
  addSomething,
  chat,
}: {
  trip: Trip;
  travellers: Traveller[];
  items: SharedTripItem[];
  /** The time of the request, in milliseconds: the board leads with what's on now. */
  now: number;
  emails: InboundEmail[];
  aiSpend: AiSpend;
  /** Who this browser said it was, from its cookie, so that the board starts out as theirs. */
  youId?: string;
  /** The upload button. A slot, because it needs the browser and the API. */
  addSomething?: ReactNode;
  /** The chat's button and window. A slot for the same reason, and because it can be switched off. */
  chat?: ReactNode;
}) {
  const details = aboutTrip(trip, items);

  const isEmpty = items.length === 0;
  // All there is to go on until a booking has a date.
  const place = [trip.destination, trip.roughDates].filter(Boolean).join(", ");

  return (
    <div>
      <TravellerProvider slug={trip.slug} travellers={travellers} rememberedId={youId}>
        <header className="flex flex-wrap items-center gap-2 px-2 pt-3.5 pb-3 sm:px-3 sm:pt-5">
          <div className="mr-auto min-w-0 flex-[1_1_100px]">
            <h1
              data-live="name"
              className="m-0 text-[20px] leading-[1.2] font-bold tracking-normal break-words"
            >
              {trip.name}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 text-[14px] leading-[1.35]">
              {(isEmpty && place) || <TripDay items={items} now={now} />}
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

        {/* Around both, so that Undo is still there after deleting the only item. */}
        <ItemEditor>
          {isEmpty ? (
            <FirstSteps name={trip.name} url={trip.url} />
          ) : (
            <YourBoard items={items} now={now} airports={airportNames(items)} />
          )}
        </ItemEditor>

        <div
          className={cn(
            "mt-2 grid grid-cols-[minmax(0,1fr)] gap-2",
            !isEmpty && "lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]",
          )}
        >
          <section
            aria-label="About this trip"
            className="rounded-[30px] bg-neutral-100 px-[clamp(20px,3vw,40px)] pt-6 pb-7 text-ink"
          >
            <TravellerList />
            <InboundEmailList emails={emails} />
            <dl
              data-live="details"
              className="m-0 mb-7 grid gap-x-8 gap-y-3 empty:hidden sm:grid-cols-2"
            >
              {details.map((detail) => (
                <div key={detail.label} className="min-w-0">
                  <dt className="text-[15px]">{detail.label}</dt>
                  <dd className="m-0 text-[18px] leading-[1.3] font-bold break-words">
                    {detail.value}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="m-0 text-[14px] text-neutral-700">
              Created {createdDate.format(new Date(trip.createdAt))}
            </p>
            <AiCostLine spend={aiSpend} />
          </section>

          {/* An empty trip leads with both of these instead. */}
          {!isEmpty && (
            <aside className="flex flex-col gap-2">
              <section
                id="share"
                data-live="share"
                className="rounded-[30px] bg-ink-raised px-[clamp(20px,2.4vw,30px)] py-[26px]"
              >
                <h2 className="m-0 mb-2.5 text-[30px] tracking-[-0.03em]">Share the trip</h2>
                <p className="m-0 mb-4 text-[16px] leading-[1.4]">
                  Drop this link in the group chat so everyone lands on this page.
                </p>
                <p className="m-0 mb-3 text-[17px] font-bold break-all">{trip.url}</p>
                <CopyButton
                  text={trip.url}
                  copiedMessage="Trip link copied"
                  size="lg"
                  className="w-full"
                >
                  Copy link
                </CopyButton>
              </section>
              <section className="flex-1 rounded-[30px] bg-ink-raised px-[clamp(20px,2.4vw,30px)] py-[26px]">
                <h2 className="m-0 mb-2.5 text-[30px] tracking-[-0.03em]">Forward your bookings</h2>
                <p className="m-0 mb-4 text-[16px] leading-[1.4]">
                  Flights, stays, tickets: forward the confirmation email to this address and it
                  lands on the trip.
                </p>
                <YourAddress />
              </section>
            </aside>
          )}
        </div>
        <WorkLine />
        {chat}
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
