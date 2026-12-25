import { findGaps } from "@/features/trip-items/flights";
import type { SharedTripItem } from "@/features/trip-items/schema";
import type { Person } from "@/features/trip-items/who";

/** What someone still has to book, while there's anything left of the trip. */
export function Missing({
  items,
  overIds,
  travellers,
  youId,
  isJustYours,
}: {
  items: SharedTripItem[];
  /** Items with nothing left to come. */
  overIds: Set<string>;
  /** Everyone going. */
  travellers: Person[];
  youId?: string | null;
  isJustYours?: boolean;
}) {
  const shown = isJustYours ? travellers.filter(({ id }) => id === youId) : travellers;
  const gaps = items.every(({ id }) => overIds.has(id)) ? [] : findGaps(items, shown, youId);
  if (gaps.length === 0) return null;
  return (
    <section
      aria-label="Still missing"
      className="rounded-3xl border-2 border-dashed border-ink-line px-5 py-3.5 text-[16px] leading-[1.4]"
    >
      <h2 className="m-0 text-[16px] leading-[1.4] font-bold tracking-normal">Still missing</h2>
      <ul className="m-0 list-none p-0 break-words">
        {gaps.map((gap) => (
          <li key={gap}>{gap}</li>
        ))}
      </ul>
    </section>
  );
}
