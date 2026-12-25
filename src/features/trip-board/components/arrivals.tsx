import { AirplaneLandingIcon, AirplaneTakeoffIcon } from "@phosphor-icons/react/ssr";

import { ItemDetails } from "@/features/trip-items/components/item-details";
import { splitDirections, travelSeparately, type Journey } from "@/features/trip-items/flights";
import { dayOf, joined, shortDay } from "@/features/trip-items/format";
import { whoFor } from "@/features/trip-items/people";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { itemKey } from "@/features/trip-live/keep-place";

import { CheckThis } from "./entry-parts";

/**
 * Who lands when, then who leaves when, each at the time that matters to the group. Only when people
 * travel separately, since otherwise the timeline above already says it, and until every flight is over.
 */
export function Arrivals({
  items,
  overIds,
  travellers = [],
}: {
  /** The whole trip: the rest of it shows which way each flight is going. */
  items: SharedTripItem[];
  /** Items with nothing left to come. */
  overIds: Set<string>;
  /** The names of everyone going. */
  travellers?: string[];
}) {
  const flights = items.filter((item) => item.category === "flight");
  if (flights.every(({ id }) => overIds.has(id))) return null;
  const directions = splitDirections(flights, items);
  if (!travelSeparately(directions)) return null;

  const { arriving, leaving } = directions;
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
        {arriving.length > 0 && (
          <Group title="Landing" journeys={arriving} travellers={travellers} />
        )}
        {leaving.length > 0 && (
          <Group title="Heading home" journeys={leaving} travellers={travellers} isLeaving />
        )}
        {unread.length > 0 && (
          <ul className={LIST}>
            {unread.map((flight) => (
              <li key={flight.id} data-live={itemKey(flight.id)} className={ROW}>
                <Heading item={flight} when="Time not given" travellers={travellers} />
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
  travellers,
  isLeaving = false,
}: {
  title: string;
  journeys: Journey[];
  travellers: string[];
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
              <Heading
                item={item}
                when={whenOf(isLeaving ? start.localTime : end.localTime)}
                travellers={travellers}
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
              {legs[0] === item.legs[0] && <ItemDetails item={item} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Heading({
  item,
  when,
  travellers,
}: {
  item: SharedTripItem;
  when: string;
  travellers: string[];
}) {
  const who = item.people.length > 0 ? (whoFor(item.people, travellers) ?? "Everyone") : item.title;
  return (
    <>
      <p className="m-0 text-[17px] font-bold">
        <span className="tabular-nums">{when}</span> {who}
      </p>
      <CheckThis item={item} />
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
