import { AirplaneLandingIcon, AirplaneTakeoffIcon } from "@phosphor-icons/react/ssr";

import { Tag } from "@/components/ui/tag";
import { ItemDetails } from "@/features/trip-items/components/item-details";
import { splitDirections, type Journey } from "@/features/trip-items/flights";
import { dayOf, joined, shortDay } from "@/features/trip-items/format";
import { displayName } from "@/features/trip-items/people";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { itemKey } from "@/features/trip-live/keep-place";

/**
 * Who lands when, then who leaves when, each at the time that matters to the group. Only with two or
 * more flight bookings, since the board already shows everything in one, and until all are over.
 */
export function Arrivals({
  items,
  overIds,
}: {
  /** The whole trip: the rest of it shows which way each flight is going. */
  items: SharedTripItem[];
  /** Items with nothing left to come. */
  overIds: Set<string>;
}) {
  const flights = items.filter((item) => item.category === "flight");
  if (flights.length < 2 || flights.every(({ id }) => overIds.has(id))) return null;

  const { arriving, leaving } = splitDirections(flights, items);
  const unread = flights.filter((flight) => flight.legs.length === 0);
  return (
    <section
      aria-label="Arrivals"
      className="min-w-0 rounded-3xl bg-neutral-100 p-5 text-neutral-900"
    >
      <h2 className="m-0 mb-3 text-[22px] font-extrabold text-ink">Arrivals</h2>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:auto-cols-fr lg:grid-flow-col">
        {arriving.length > 0 && <Group title="Landing" journeys={arriving} />}
        {leaving.length > 0 && <Group title="Heading home" journeys={leaving} isLeaving />}
        {unread.length > 0 && (
          <ul className={LIST}>
            {unread.map((flight) => (
              <li key={flight.id} data-live={itemKey(flight.id)} className={ROW}>
                <Heading item={flight} when="Time not given" />
                <Extras item={flight} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const LIST =
  "m-0 list-none overflow-hidden rounded-control border border-neutral-300 bg-neutral-100 p-0";
const ROW =
  "border-b border-neutral-300 px-4 py-3 text-[13px] leading-5 break-words text-neutral-600 last:border-b-0";

function Group({
  title,
  journeys,
  isLeaving = false,
}: {
  title: string;
  journeys: Journey[];
  isLeaving?: boolean;
}) {
  const DirectionIcon = isLeaving ? AirplaneTakeoffIcon : AirplaneLandingIcon;
  return (
    <div>
      <h3 className="m-0 mb-2 flex items-center gap-2 text-[14px] font-medium text-neutral-900">
        <DirectionIcon size={18} className="shrink-0 text-accent-600" aria-hidden />
        {title}
      </h3>
      <ul className={LIST}>
        {journeys.map(({ item, legs }) => {
          const start = legs[0].departure;
          const end = legs.at(-1)!.arrival;
          const via = legs.slice(0, -1).map((leg) => leg.arrival.airport);
          return (
            <li
              // A booking can be here twice: there and back.
              key={`${item.id}-${item.legs.indexOf(legs[0])}`}
              data-live={itemKey(item.id)}
              className={ROW}
            >
              <Heading item={item} when={whenOf(isLeaving ? start.localTime : end.localTime)} />
              <p className="m-0 tabular-nums">
                {joined([
                  isLeaving
                    ? `${place(start.airport)} to ${place(end.airport)}`
                    : `${place(end.airport)} from ${place(start.airport)}`,
                  via.length > 0 && `via ${via.map(place).join(", ")}`,
                  legs.map((leg) => leg.flightNumber ?? "flight number not given").join(", "),
                ])}
              </p>
              <p className="m-0 tabular-nums">
                {isLeaving
                  ? end.localTime && `Lands ${otherEnd(end.localTime, start.localTime)}`
                  : start.localTime && `Leaves ${otherEnd(start.localTime, end.localTime)}`}
              </p>
              {/* Once per booking, not once per direction. */}
              <Extras item={item} withDetails={legs[0] === item.legs[0]} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Heading({ item, when }: { item: SharedTripItem; when: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[15px] leading-[1.45] text-neutral-900">
      <p className="m-0 min-w-0">
        <span className="font-medium tabular-nums">{when}</span>{" "}
        {item.people.length > 0 ? item.people.map(displayName).join(", ") : item.title}
      </p>
      {item.needsCheck && <Tag tone="subtle">Check this</Tag>}
    </div>
  );
}

function Extras({ item, withDetails = true }: { item: SharedTripItem; withDetails?: boolean }) {
  return (
    <>
      {item.duplicateNote && <p className="m-0 text-accent-800">{item.duplicateNote}</p>}
      {withDetails && <ItemDetails item={item} />}
    </>
  );
}

const place = (airport: string | null) => airport ?? "airport not given";

/** "Fri 11 Jun, 11:00", or as much of it as the booking gave. */
function whenOf(localTime: string | null): string {
  if (!localTime) return "Time not given";
  return [shortDay.format(dayOf(localTime)), localTime.slice(11) || "time not given"].join(", ");
}

/** The time at the other end, with the day only when it's a different one. */
function otherEnd(localTime: string, besides: string | null): string {
  const isSameDay = besides?.slice(0, 10) === localTime.slice(0, 10);
  const time = localTime.slice(11);
  return isSameDay && time ? time : whenOf(localTime);
}
