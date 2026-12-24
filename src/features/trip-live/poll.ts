import { isWorking, type TripStatus } from "./schema";

const WORKING_MS = 3_000;
const IDLE_MS = 15_000;
const MAX_MS = 4 * 60_000;

/** How long to wait before asking again. Doubles from the second failure in a row. */
export function pollDelay(status: TripStatus | undefined, failures: number): number {
  if (failures > 1) return Math.min(IDLE_MS * 2 ** (failures - 1), MAX_MS);
  return status && failures === 0 && isWorking(status) ? WORKING_MS : IDLE_MS;
}
