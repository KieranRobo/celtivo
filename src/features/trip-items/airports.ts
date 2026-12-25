import names from "./airport-names.json";
import type { SharedTripItem } from "./schema";

const NAMES: Record<string, string> = names;

/**
 * What to call the airports on these items, by code. One we don't know is left out, and shown by its
 * code. The whole list is large, so look names up on the server and send the browser only these.
 */
export function airportNames(items: SharedTripItem[]): Record<string, string> {
  const codes = items
    .flatMap(({ legs }) => legs)
    .flatMap((leg) => [leg.departure.airport, leg.arrival.airport])
    .filter((code) => code !== null && Object.hasOwn(NAMES, code));
  return Object.fromEntries(codes.map((code) => [code, NAMES[code!]]));
}
