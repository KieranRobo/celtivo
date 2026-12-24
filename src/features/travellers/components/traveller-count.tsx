"use client";

import { useTravellers } from "./traveller-provider";

export function TravellerCount() {
  const { length } = useTravellers().travellers;
  if (length === 0) return "Nobody yet";
  return `${length} ${length === 1 ? "person" : "people"}`;
}
