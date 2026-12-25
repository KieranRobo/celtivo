import { isOn, isUnsaid, mayShareSomeone, type WhoIsOn } from "@/features/trip-items/who";

import type { BoardEntry, Group } from "./board";
import { isHire, isJourney } from "./kinds";

const HOUR = 3_600_000;
/** Getting on another ride this soon after the last means they're still on the way. */
const CONNECTION_HOURS = 3;
/** How long after arriving checking in stays on the board, unless something else begins first. */
const CHECK_IN_HOURS = 2;

/**
 * Check-in opens at a set hour, but someone who's still travelling can't have done it. This finds when they
 * arrive, if that's after it opens, or null to leave the check-in at its own time. For someone staying
 * there it goes by their own journeys, and for anyone else by those of whoever is.
 *
 * 1. Take their journeys that day: flights and rides, not hire.
 * 2. Only go on if each carries all of them, or hasn't been said, and no two overlap. Bookings for the same
 *    flight count together. Otherwise people arrive separately, and whoever is first can check in.
 * 3. Rides within 3 hours of each other are one trip there.
 * 4. The trip there counts if it's under way when check-in opens. One that sets off later counts only if
 *    it's the day's first and they can't be there yet: it has a flight, or they check out of
 *    another stay that day. A bus at 17:00 on its own could be an evening out from the hotel.
 *
 * An arrival time the booking doesn't give is guessed, as everywhere on the board, and never shown.
 */
export function arrivalBefore(
  checkIn: BoardEntry,
  allMoments: BoardEntry[],
  { travellers, youId }: Group,
): { opensAt: string; start: number; end: number } | null {
  const { date, time: opensAt, start: opens } = checkIn;
  if (!opensAt) return null;
  const staying = checkIn.on;
  const isYourStay = Boolean(youId) && (isUnsaid(staying) || isOn(staying, youId!));
  const guests: WhoIsOn = isYourStay ? [youId!] : isUnsaid(staying) ? "everyone" : staying;
  const moments = allMoments.filter(({ on }) => mayShareSomeone(on, guests));
  const journeys = sharingFlights(
    moments
      .filter(({ item, time }) => time && isJourney(item))
      .filter((journey) => journey.date === date || journey.endDate === date),
  ).sort((a, b) => a.start - b.start);

  const guestIds = guests === "everyone" ? travellers.map(({ id }) => id) : guests;
  const isForAll = ({ on }: Ride) =>
    on.some((one) => isUnsaid(one) || one === "everyone") ||
    (guestIds.length > 0 && guestIds.every((id) => on.some((one) => isOn(one, id))));
  if (!journeys.every(isForAll)) return null;

  const trips: Ride[][] = [];
  for (const journey of journeys) {
    const previous = trips.at(-1)?.at(-1);
    if (previous && journey.start < (previous.isEndGuessed ? previous.start : previous.end)) {
      return null;
    }
    if (previous && journey.start - previous.end <= CONNECTION_HOURS * HOUR) {
      trips.at(-1)!.push(journey);
    } else trips.push([journey]);
  }

  const movesOn = moments.some(
    (entry) => entry.edge === "end" && entry.item.category === "stay" && entry.date === date,
  );
  const tripThere = trips.find((trip, index) => {
    if (trip.at(-1)!.end <= opens) return false;
    if (trip[0].start <= opens) return true;
    return index === 0 && (movesOn || trip.some(({ leg }) => leg));
  });
  if (!tripThere) return null;

  const start = tripThere.at(-1)!.end;
  const nextStart = Math.min(
    ...moments
      .filter((entry) => entry.time && !entry.edge && !isHire(entry.item) && entry.start > start)
      .map((entry) => entry.start),
  );
  return { opensAt, start, end: Math.min(start + CHECK_IN_HOURS * HOUR, nextStart) };
}

type Ride = Pick<BoardEntry, "leg" | "start" | "end" | "isEndGuessed"> & {
  /** Who each booking for it is for. */
  on: WhoIsOn[];
};

/** Bookings for the same flight as one, with everyone on it. */
function sharingFlights(journeys: BoardEntry[]): Ride[] {
  const rides: Ride[] = [];
  for (const { leg, start, end, isEndGuessed, on } of journeys) {
    const same =
      leg &&
      rides.find(
        (ride) =>
          ride.start === start &&
          ride.leg?.departure.airport === leg.departure.airport &&
          ride.leg?.arrival.airport === leg.arrival.airport,
      );
    if (same) same.on.push(on);
    else rides.push({ leg, start, end, isEndGuessed, on: [on] });
  }
  return rides;
}
