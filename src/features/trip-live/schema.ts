/** What an open trip page polls for. It says that something changed, never what. */
export type TripStatus = {
  /** Changes whenever anything the trip page shows does. */
  fingerprint: string;
  /** Forwarded emails being read, or about to be. Those waiting for a later retry don't count. */
  reading: number;
  /** The page is being arranged again, or will be in a moment. */
  isArranging: boolean;
};

export const isWorking = ({ reading, isArranging }: TripStatus) => reading > 0 || isArranging;
