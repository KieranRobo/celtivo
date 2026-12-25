import {
  AirplaneTiltIcon,
  BedIcon,
  ForkKnifeIcon,
  MapPinIcon,
  TicketIcon,
  VanIcon,
} from "@phosphor-icons/react/ssr";

import type { TripItemCategory } from "@/features/trip-items/schema";
import { cn } from "@/lib/utils";

/** Each kind of plan has one colour, wherever it appears. */
export const KINDS: Record<TripItemCategory, { icon: typeof BedIcon; colour: string }> = {
  flight: { icon: AirplaneTiltIcon, colour: "bg-trip-flight text-neutral-100" },
  stay: { icon: BedIcon, colour: "bg-trip-stay text-neutral-100" },
  transport: { icon: VanIcon, colour: "bg-trip-transport text-ink" },
  food: { icon: ForkKnifeIcon, colour: "bg-trip-food text-ink" },
  activity: { icon: TicketIcon, colour: "bg-trip-activity text-ink" },
  other: { icon: MapPinIcon, colour: "bg-trip-other text-ink" },
};

/** The kind's icon in its colour, or in the card's own colour when it's on a card of that kind. */
export function KindDisc({
  category,
  isOnColour = false,
  isSmall = false,
}: {
  category: TripItemCategory;
  isOnColour?: boolean;
  isSmall?: boolean;
}) {
  const { icon: KindIcon, colour } = KINDS[category];
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full",
        isSmall ? "size-8" : "size-10",
        isOnColour ? "bg-current/15" : colour,
      )}
    >
      <KindIcon size={isSmall ? 17 : 21} weight="bold" aria-hidden />
    </span>
  );
}
