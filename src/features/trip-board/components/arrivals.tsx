import { AirplaneLandingIcon, AirplaneTakeoffIcon } from "@phosphor-icons/react/ssr";

import { ItemDetails } from "@/features/trip-items/components/item-details";
import {
  isSameFlight,
  splitDirections,
  travelSeparately,
  type Journey,
} from "@/features/trip-items/flights";
import { dayOf, joined, shortDay } from "@/features/trip-items/format";
import type { SharedTripItem } from "@/features/trip-items/schema";
import type { WhoIsOn } from "@/features/trip-items/who";
import { listed, whoLabel } from "@/features/trip-items/who-words";
import { itemKey } from "@/features/trip-live/keep-place";

import type { Group as TripGroup } from "../board";
import { CheckThis } from "./entry-parts";

/**
 * Who lands when, then who leaves when, each at the time that matters to the group. Only when people
 * travel separately, since otherwise the timeline above already says it, and until every flight is over.
 */
export function Arrivals({
  items,
  overIds,
  travellers,
  youId,
}: {
  /** The whole trip: the rest of it shows which way each flight is going. */
  items: SharedTripItem[];
  /** Items with nothing left to come. */
  overIds: Set<string>;
} & Pick<TripGroup, "travellers" | "youId">) {
  const flights = items.filter((item) => item.category === "flight");
  if (flights.every(({ id }) => overIds.has(id))) return null;
  const directions = splitDirections(flights, items, travellers);
  if (!travelSeparately(directions)) return null;

  const { arriving, leaving } = directions;
  const group = { travellers, youId };
  const unread = flights.filter((flight) => flight.legs.length === 0);
  return (
    <section
      aria-label="Arrivals"
      className="min-w-0 rounded-[30px] bg-neutral-100 px-[22px] py-5 text-ink lg:px-9 lg:py-7"
    >
      <h2 className="m-0 mb-3 text-[26px] leading-tight font-extrabold tracking-[-0.02em]">
        Arrivals
      </h2>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:auto-cols-fr lg:grid-flow-col lg:gap-12">
        {arriving.length > 0 && <Group title="Landing" journeys={arriving} group={group} />}
        {leaving.length > 0 && (
          <Group title="Heading home" journeys={leaving} group={group} isLeaving />
        )}
        {unread.length > 0 && (
          <ul className={LIST}>
            {unread.map((flight) => (
              <li key={flight.id} data-live={itemKey(flight.id)} className={ROW}>
                <Heading
                  bookings={[flight]}
                  on={flight.who.on}
                  when="Time not given"
                  group={group}
                />
                <ItemDetails item={flight} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const LIST = "m-0 list-none p-0";
const ROW =
  "border-t border-neutral-300 py-3 text-[15px] leading-[1.4] [overflow-wrap:anywhere] first:border-t-0 first:pt-1";

function Group({
  title,
  journeys,
  group,
  isLeaving = false,
}: {
  title: string;
  journeys: Journey[];
  group: TripGroup;
  isLeaving?: boolean;
}) {
  const DirectionIcon = isLeaving ? AirplaneTakeoffIcon : AirplaneLandingIcon;
  return (
    <div>
      <h3 className="m-0 mb-1.5 flex items-center gap-2 text-[17px] font-bold">
        <DirectionIcon size={20} weight="bold" className="shrink-0 text-trip-flight" aria-hidden />
        {title}
      </h3>
      <ul className={LIST}>
        {journeys.map(({ item, legs, bookings, on }) => {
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
              <Heading
                bookings={bookings}
                on={on}
                when={whenOf(isLeaving ? start.localTime : end.localTime)}
                group={group}
              />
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
              {bookings
                .filter((one) => isFirstLeg(one, legs[0]))
                .map((one) => (
                  <ItemDetails key={one.id} item={one} />
                ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const isFirstLeg = ({ legs: [first] }: SharedTripItem, leg: Journey["legs"][number]) =>
  first !== undefined && isSameFlight(first, leg);

function Heading({
  bookings,
  on,
  when,
  group: { travellers, youId },
}: {
  bookings: SharedTripItem[];
  on: WhoIsOn;
  when: string;
  group: TripGroup;
}) {
  // Until someone says, the names on the booking are the best there is.
  const names = bookings.flatMap(({ who }) => who.names.map(({ name }) => name));
  const who =
    whoLabel(on, travellers, youId) ?? (names.length > 0 ? listed(names) : bookings[0].title);
  return (
    <>
      <p className="m-0 text-[17px] font-bold">
        <span className="tabular-nums">{when}</span> {who}
      </p>
      {bookings.map((item) => (
        <CheckThis key={item.id} item={item} />
      ))}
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
