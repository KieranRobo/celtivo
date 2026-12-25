"use client";

import { useState } from "react";

import { TripBoard } from "@/features/trip-board/components/trip-board";
import { TripDay } from "@/features/trip-board/components/trip-day";

import { exampleTrips } from "../example-trips";

/**
 * Made-up trips on the real board, each stopped at a moment that shows something different. Airport
 * names are looked up on the server, where the full list stays.
 */
export function ExampleTrips({ airports }: { airports: Record<string, string> }) {
  const [shownId, setShownId] = useState(exampleTrips[0].id);
  const shown = exampleTrips.find(({ id }) => id === shownId)!;

  return (
    <section id="example" aria-labelledby="example-heading" className="pt-[clamp(52px,6.4vw,88px)]">
      <div className="px-[clamp(12px,2.4vw,32px)]">
        <h2 id="example-heading" className="headline max-w-[18ch] text-[clamp(38px,5.4vw,72px)]">
          A birthday weekend or two weeks in Japan
        </h2>
        <p className="m-0 mt-4 max-w-[58ch] text-[19px] leading-[1.4]">
          What&apos;s on now and what&apos;s next come first, then every day after. It changes as
          the trip goes on. Pick one.
        </p>
      </div>
      <div
        role="group"
        aria-label="Example trips"
        className="mt-6 grid gap-2 sm:grid-cols-3 sm:px-[clamp(0px,2vw,24px)]"
      >
        {exampleTrips.map((trip) => (
          <button
            key={trip.id}
            type="button"
            aria-pressed={trip.id === shownId}
            onClick={() => setShownId(trip.id)}
            className="cursor-pointer rounded-3xl border-2 border-ink-line bg-transparent px-[22px] py-3.5 text-left text-neutral-100 transition-colors hover:bg-ink-raised aria-pressed:border-neutral-100 aria-pressed:bg-neutral-100 aria-pressed:text-ink"
          >
            <span className="block text-[20px] leading-[1.2] font-extrabold">{trip.label}</span>
            <span className="block text-[16px]">{trip.size}</span>
          </button>
        ))}
      </div>

      <div className="mt-5 flex items-center gap-2 px-2 pb-3">
        <div className="mr-auto min-w-0">
          <h3 className="m-0 text-[20px] leading-[1.2] font-bold tracking-normal">{shown.name}</h3>
          <p className="m-0 text-[15px] leading-[1.35]">
            <TripDay items={shown.items} now={shown.now} isStopped />
          </p>
        </div>
        <p className="m-0 rounded-full border-2 border-ink-line px-3.5 py-1 text-[15px] font-bold">
          Example trip
        </p>
      </div>
      <TripBoard
        key={shown.id}
        items={shown.items}
        now={shown.now}
        travellers={shown.travellers}
        airports={airports}
        isStopped
      />
    </section>
  );
}
