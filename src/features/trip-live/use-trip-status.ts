"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { pollDelay } from "./poll";
import type { TripStatus } from "./schema";

const TIMEOUT_MS = 10_000;

const queryKey = (slug: string) => ["trip-status", slug];

async function fetchTripStatus(slug: string): Promise<TripStatus> {
  const response = await fetch(`/api/trips/${encodeURIComponent(slug)}/status`, {
    cache: "no-store",
    // One that never answers would hold up every later check.
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Trip status: ${response.status}`);
  return response.json();
}

/** Polls the trip's status while the tab is visible, and at once on return or reconnect. */
export function useTripStatus(slug: string) {
  // React Query keeps no count of failures in a row once each is final, as they are here.
  const failures = useRef(0);
  return useQuery({
    queryKey: queryKey(slug),
    queryFn: async () => {
      try {
        const status = await fetchTripStatus(slug);
        failures.current = 0;
        return status;
      } catch (error) {
        failures.current++;
        throw error;
      }
    },
    // The app's default of a minute would stop the check on return to the tab.
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchIntervalInBackground: false,
    retry: false,
    refetchInterval: ({ state }) => pollDelay(state.data, failures.current),
  });
}

/** Checks now, after this browser changed something, instead of at the next poll. */
export function useCheckTrip(slug: string) {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: queryKey(slug) });
}
