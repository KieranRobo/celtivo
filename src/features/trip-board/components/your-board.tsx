"use client";

import type { ComponentProps } from "react";

import { useTravellers } from "@/features/travellers/components/traveller-provider";

import { TripBoard } from "./trip-board";

/** The board as whoever this browser belongs to sees it. */
export function YourBoard(
  props: Pick<ComponentProps<typeof TripBoard>, "items" | "now" | "airports">,
) {
  const { travellers, you } = useTravellers();
  return <TripBoard {...props} travellers={travellers} youId={you?.id} />;
}
