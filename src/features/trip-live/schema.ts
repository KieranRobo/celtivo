/** What an open trip page polls for. It says that something changed, never what. */
export type TripStatus = {
  /** Changes whenever anything the trip page shows does. */
  fingerprint: string;
  /** Forwarded emails being read, or about to be. Those waiting for a later retry don't count. */
  reading: number;
};

export const isWorking = ({ reading }: TripStatus) => reading > 0;
