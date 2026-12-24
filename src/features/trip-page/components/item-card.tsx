import type { ReactNode } from "react";

import { Tag } from "@/components/ui/tag";
import {
  AddedBy,
  dayOf,
  DetailList,
  ICONS,
  ItemDetails,
  itemFacts,
  joined,
  Route,
  shortDay,
} from "@/features/trip-items/components/trip-timeline";
import type { SharedTripItem } from "@/features/trip-items/schema";

import { itemKey } from "@/features/trip-live/keep-place";

import { displayName } from "../people";
import { Note } from "./note";

export function StayCard({ item, note }: { item: SharedTripItem; note: string | null }) {
  const { startsLocal, endsLocal } = item;
  return (
    <Card item={item} note={note}>
      <dl className="m-0 mt-3 grid grid-cols-2 gap-x-4 tabular-nums">
        <When label="Check in" localTime={startsLocal} />
        <When label="Check out" localTime={endsLocal} />
      </dl>
      <People item={item} />
      <ItemDetails summary={item.summary} details={item.details} />
    </Card>
  );
}

/** Any one item. The details Claude picked are in view and the rest are behind a tap. */
export function ItemCard({
  item,
  detailLabels,
  note,
}: {
  item: SharedTripItem;
  detailLabels: string[];
  note: string | null;
}) {
  const picked = item.details.filter((detail) => detailLabels.includes(detail.label));
  const rest = item.details.filter((detail) => !detailLabels.includes(detail.label));
  return (
    <Card item={item} note={note}>
      {item.legs.map((leg, index) => (
        <p key={index} className="m-0 text-neutral-900 tabular-nums">
          {leg.departure.localTime && `${shortDay.format(dayOf(leg.departure.localTime))} · `}
          <Route leg={leg} />
          {leg.flightNumber && ` · ${leg.flightNumber}`}
        </p>
      ))}
      {item.legs.length === 0 && (
        <p className="m-0 text-neutral-900 tabular-nums">{whenLine(item)}</p>
      )}
      <People item={item} />
      {picked.length > 0 && <DetailList details={picked} className="mt-2" />}
      <ItemDetails summary={item.summary} details={rest} />
    </Card>
  );
}

function Card({
  item,
  note,
  children,
}: {
  item: SharedTripItem;
  note: string | null;
  children: ReactNode;
}) {
  const CategoryIcon = ICONS[item.category];
  return (
    <section
      aria-label={item.title}
      data-live={itemKey(item.id)}
      className="rounded-control border border-neutral-300 bg-neutral-100 px-4 py-4 text-[14px] leading-[1.45] break-words text-neutral-600"
    >
      <div className="flex gap-3">
        <CategoryIcon size={20} className="mt-px shrink-0 text-accent-600" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2 className="m-0 min-w-0 text-[17px] leading-[1.3] text-neutral-900">{item.title}</h2>
            {item.needsCheck && <Tag tone="subtle">Check this</Tag>}
          </div>
          <p className="m-0 text-[13px]">{itemFacts({ ...item, startsLocal: null })}</p>
          {item.location && <p className="m-0">{item.location}</p>}
          {children}
          <AddedBy item={item} />
          {item.duplicateNote && <p className="m-0 mt-1 text-accent-800">{item.duplicateNote}</p>}
          {note && <Note className="mt-3">{note}</Note>}
        </div>
      </div>
    </section>
  );
}

function When({ label, localTime }: { label: string; localTime: string | null }) {
  const time = localTime?.slice(11);
  return (
    <div>
      <dt className="text-[13px]">{label}</dt>
      <dd className="m-0 text-[15px] text-neutral-900">
        {localTime ? shortDay.format(dayOf(localTime)) : "No date yet"}
        {time && <span className="block">{time}</span>}
      </dd>
    </div>
  );
}

function People({ item }: { item: SharedTripItem }) {
  if (item.people.length === 0) return null;
  return <p className="m-0 mt-2">{item.people.map(displayName).join(", ")}</p>;
}

/** "Sat 12 Jun, 09:00 to 11:00", with whatever the booking didn't say left out or said so. */
function whenLine({ startsLocal, endsLocal, endTimeZone }: SharedTripItem): string {
  if (!startsLocal && !endsLocal) return "No date yet";
  const day = (local: string) => shortDay.format(dayOf(local));
  const place = endTimeZone?.split("/").at(-1)?.replaceAll("_", " ");
  if (!startsLocal) return `Until ${joinWhen(day(endsLocal!), endsLocal!.slice(11))}`;

  const isSameDay = endsLocal?.slice(0, 10) === startsLocal.slice(0, 10);
  const endTime = endsLocal?.slice(11);
  const end = endsLocal && joinWhen(!isSameDay && day(endsLocal), endTime);
  return joined([
    [
      joinWhen(day(startsLocal), startsLocal.slice(11)),
      end && `to ${end}`,
      end && endTime && place && `(${place} time)`,
    ]
      .filter(Boolean)
      .join(" "),
    !startsLocal.slice(11) && "Time not given",
  ]);
}

const joinWhen = (day: string | false, time: string | undefined) =>
  [day, time].filter(Boolean).join(", ");
