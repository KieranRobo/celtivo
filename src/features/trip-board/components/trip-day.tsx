"use client";

import type { SharedTripItem } from "@/features/trip-items/schema";

import { useNow } from "../use-now";
import { tripDay } from "../words";

/** "Day 2 of 4" */
export function TripDay({ items, now }: { items: SharedTripItem[]; now: number }) {
  return tripDay(items, useNow(now)) ?? "No dates yet";
}
