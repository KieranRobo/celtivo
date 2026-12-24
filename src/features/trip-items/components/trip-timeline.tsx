import {
  AirplaneTiltIcon,
  BedIcon,
  ForkKnifeIcon,
  MapPinIcon,
  TicketIcon,
  VanIcon,
} from "@phosphor-icons/react/ssr";

import { Tag } from "@/components/ui/tag";
import { itemKey } from "@/features/trip-live/keep-place";
import { cn } from "@/lib/utils";

import type { FlightLeg, SharedTripItem, TripItemCategory } from "../schema";
import { buildTimeline, type TimelineEntry } from "../timeline";

export const ICONS: Record<TripItemCategory, typeof AirplaneTiltIcon> = {
  flight: AirplaneTiltIcon,
  stay: BedIcon,
  transport: VanIcon,
  food: ForkKnifeIcon,
  activity: TicketIcon,
  other: MapPinIcon,
};

// Local times are stored as printed, so format them as UTC to show exactly that.
const longDay = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
export const shortDay = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
export const dayOf = (local: string) => new Date(`${local.slice(0, 10)}T00:00:00Z`);

/** Everything on the trip in date order: what shows when there's no composed page. */
export function TripTimeline({ items }: { items: SharedTripItem[] }) {
  return (
    <section aria-labelledby="trip-timeline" className="mt-10">
      <h2
        id="trip-timeline"
        className="m-0 mb-3 text-[11px] font-normal tracking-[0.1em] text-accent-700 uppercase"
      >
        Timeline
      </h2>
      {items.length === 0 ? (
        <p className="m-0 rounded-control border border-dashed border-neutral-300 px-4 py-5 text-[14px] text-neutral-600">
          Nothing booked yet. Forward a confirmation for a flight, a stay or anything else, or add a
          screenshot, and it shows up here.
        </p>
      ) : (
        <TimelineDays items={items} />
      )}
    </section>
  );
}

/** Items by day. Also the composed page's timeline block. */
export function TimelineDays({ items }: { items: SharedTripItem[] }) {
  return (
    <div className="flex flex-col gap-5">
      {buildTimeline(items).map(({ date, entries }) => (
        <div key={date ?? "undated"}>
          <h3 className="m-0 mb-2 text-[14px] font-medium text-neutral-900 tabular-nums">
            {date ? <time dateTime={date}>{longDay.format(dayOf(date))}</time> : "No date yet"}
          </h3>
          <ol className="m-0 list-none overflow-hidden rounded-control border border-neutral-300 bg-neutral-100 p-0">
            {entries.map((entry) => (
              <Entry key={entry.key} entry={entry} />
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

function Entry({ entry: { item, leg, time } }: { entry: TimelineEntry }) {
  const CategoryIcon = ICONS[item.category];
  const facts = leg ? flightFacts(item, leg) : itemFacts(item);
  const ends = leg ? null : endOf(item);

  return (
    <li
      data-live={itemKey(item.id)}
      className="flex gap-3 border-b border-neutral-300 px-4 py-3 last:border-b-0"
    >
      <CategoryIcon size={18} className="mt-0.5 shrink-0 text-accent-600" aria-hidden />
      <div className="min-w-0 flex-1 text-[13px] leading-5 break-words text-neutral-600">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <p className="m-0 min-w-0 text-[15px] text-neutral-900 tabular-nums">
            {leg ? (
              <Route leg={leg} />
            ) : (
              <>
                {time && `${time} · `}
                {item.title}
              </>
            )}
          </p>
          {item.needsCheck && <Tag tone="subtle">Check this</Tag>}
        </div>
        {facts && <p className="m-0">{facts}</p>}
        {ends && <p className="m-0 tabular-nums">{ends}</p>}
        {item.location && <p className="m-0">{item.location}</p>}
        {item.duplicateNote && <p className="m-0 text-accent-800">{item.duplicateNote}</p>}
        {item.people.length > 0 && <p className="m-0">{item.people.join(", ")}</p>}
        <AddedBy item={item} />
        <ItemDetails summary={item.summary} details={item.details} />
      </div>
    </li>
  );
}

/** Who uploaded or forwarded it, which needn't be who it's for. */
export function AddedBy({ item }: { item: SharedTripItem }) {
  return item.addedBy && <p className="m-0 text-xs">Added by {item.addedBy}</p>;
}

/** Everything else about an item, behind a tap. */
export function ItemDetails({ summary, details }: Pick<SharedTripItem, "summary" | "details">) {
  if (!summary && details.length === 0) return null;
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-accent-700">Details</summary>
      {summary && <p className="m-0 mt-1.5">{summary}</p>}
      {details.length > 0 && <DetailList details={details} className="mt-1.5" />}
    </details>
  );
}

export function DetailList({
  details,
  className,
}: Pick<SharedTripItem, "details"> & { className?: string }) {
  return (
    <dl className={cn("m-0 flex flex-col gap-1", className)}>
      {details.map((detail, index) => (
        <div key={index}>
          <dt className="inline text-neutral-900">{detail.label}: </dt>
          <dd className="m-0 inline">{detail.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "LGW 07:10 → AGP 11:00", each in its airport's local time. */
export function Route({ leg: { departure, arrival } }: { leg: FlightLeg }) {
  const end = ({ airport, localTime }: FlightLeg["departure"]) =>
    [airport ?? "Airport not given", localTime?.slice(11)].filter(Boolean).join(" ");
  const landsLater =
    arrival.localTime &&
    departure.localTime &&
    arrival.localTime.slice(0, 10) !== departure.localTime.slice(0, 10);
  return (
    <>
      {end(departure)} → {end(arrival)}
      {landsLater && (
        <span className="text-[13px] text-neutral-600">
          {" "}
          ({shortDay.format(dayOf(arrival.localTime!))})
        </span>
      )}
    </>
  );
}

function flightFacts(item: SharedTripItem, leg: FlightLeg): string {
  return joined([
    leg.flightNumber ?? "Flight number not given",
    leg.airline ?? item.provider,
    !leg.departure.localTime?.slice(11) && "Time not given",
  ]);
}

export function itemFacts(item: SharedTripItem): string {
  // Haiku often puts the provider in the title, where it needn't be said twice.
  const provider = item.provider && !item.title.includes(item.provider) && item.provider;
  // Kinds come in lower case: "car rental".
  const kind = item.kind.charAt(0).toUpperCase() + item.kind.slice(1);
  return joined([
    kind,
    provider,
    item.startsLocal && !item.startsLocal.slice(11) && "Time not given",
  ]);
}

/** "Until Mon 14 Jun, 11:00", with the place when its clocks differ from the start's. */
function endOf({ startsLocal, endsLocal, endTimeZone }: SharedTripItem): string | null {
  if (!endsLocal) return null;
  const time = endsLocal.slice(11);
  const isSameDay = startsLocal?.slice(0, 10) === endsLocal.slice(0, 10);
  if (isSameDay && !time) return null;
  const when = [!isSameDay && shortDay.format(dayOf(endsLocal)), time].filter(Boolean).join(", ");
  const place = endTimeZone?.split("/").at(-1)?.replaceAll("_", " ");
  return `Until ${when}${place && time ? ` (${place} time)` : ""}`;
}

export function joined(parts: (string | null | false | undefined)[]): string {
  return parts.filter(Boolean).join(" · ");
}
