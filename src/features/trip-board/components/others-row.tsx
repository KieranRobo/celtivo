import { CaretDownIcon } from "@phosphor-icons/react/ssr";

import { capitalised } from "@/features/trip-items/format";
import { WhoIconButton } from "@/features/whos-on/components/who-button";

import type { BoardEntry } from "../board";
import { placeOf, timesOf, whoIsOn } from "../words";
import { Bookings, targetOf, type View } from "./entry-parts";
import { KindDisc } from "./kind-disc";

/** Someone else's plan: small, and led by whose it is. A tap shows the rest. */
export function OthersRow({ entry, view }: { entry: BoardEntry; view: View }) {
  const place = placeOf(entry);
  return (
    <div className="flex items-start gap-2 rounded-[22px] border-2 border-ink-line py-1.5 pr-2 pl-2.5 text-[15px] leading-[1.35] [overflow-wrap:anywhere] text-neutral-100">
      <details className="group min-w-0 flex-1">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded-2xl focus-visible:outline-current [&::-webkit-details-marker]:hidden">
          <KindDisc category={entry.item.category} isSmall />
          <span className="min-w-0 flex-1">
            <h3 className="m-0 text-[16px] leading-[1.25] font-extrabold tracking-normal">
              {whoIsOn(entry, view)}
            </h3>
            <span className="block">
              {entry.title}
              {entry.date && `, ${timesOf(entry)}`}
            </span>
          </span>
          <CaretDownIcon
            size={16}
            weight="bold"
            aria-hidden
            className="shrink-0 group-open:rotate-180"
          />
        </summary>
        <div className="pt-1 pb-1.5 pl-[42px]">
          {place && <p className="m-0">{capitalised(place)}</p>}
          <Bookings entry={entry} />
        </div>
      </details>
      <WhoIconButton target={targetOf(entry, view)} />
    </div>
  );
}
