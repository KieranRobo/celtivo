"use client";

import type { SharedTripItem } from "@/features/trip-items/schema";

import { useNow } from "../use-now";
import { tripDay } from "../words";

/** "Day 2 of 4" */
export function TripDay({
  items,
  now,
  isStopped,
}: {
  items: SharedTripItem[];
  now: number;
  isStopped?: boolean;
}) {
  return tripDay(items, useNow(now, isStopped)) ?? "No dates yet";
}
