import { SparkleIcon, WarningCircleIcon } from "@phosphor-icons/react/ssr";

import type { SharedTripItem } from "@/features/trip-items/schema";
import { Arrivals } from "@/features/trip-page/components/arrivals";
import { findGaps, type TripPageView } from "@/features/trip-page/view";

import { Note } from "./note";

type Props = { items: SharedTripItem[]; page: TripPageView | null };

/** What needs someone to act: clashes Claude noticed, and gaps our code found. */
export function TripAlerts({
  items,
  page,
  overIds,
}: Props & {
  /** Items with nothing left to come. A clash between them is no longer worth raising. */
  overIds: Set<string>;
}) {
  const gaps = items.every(({ id }) => overIds.has(id)) ? [] : findGaps(items);
  const alerts = (page?.blocks ?? [])
    .filter((block) => block.type === "alert")
    .filter(({ itemIds }) => itemIds.length === 0 || !itemIds.every((id) => overIds.has(id)));

  return (
    <>
      {alerts.map((alert, index) => (
        <section
          key={index}
          aria-label="Worth sorting out"
          data-live="alert"
          className="flex gap-3 rounded-3xl bg-trip-other px-[22px] py-4 text-ink"
        >
          <WarningCircleIcon size={26} weight="bold" className="shrink-0" aria-hidden />
          <p className="m-0 min-w-0 text-[17px] leading-[1.35] font-medium break-words">
            {alert.text}
            <SparkleIcon
              size={15}
              weight="fill"
              className="ml-1.5 inline align-[-1px]"
              aria-label="AI note"
            />
          </p>
        </section>
      ))}

      {gaps.length > 0 && (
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
      )}
    </>
  );
}

/** The rest of what Claude had to say, and who lands and leaves when. */
export function TripNotes({ items, page }: Props) {
  if (!page) return null;
  const { headline, blocks } = page;
  const checklists = blocks.filter((block) => block.type === "checklist");
  const arrivals = blocks.filter((block) => block.type === "arrivals");
  const isWritten = blocks.some(
    (block) =>
      block.type === "alert" || block.type === "checklist" || ("note" in block && block.note),
  );

  return (
    <>
      {(headline || isWritten) && (
        <div className="px-3 pt-4">
          {headline && (
            <p className="m-0 max-w-[60ch] text-[20px] leading-[1.3] font-medium break-words">
              {headline}
            </p>
          )}
          <p className="m-0 mt-1.5 flex items-center gap-1.5 text-[13px]">
            <SparkleIcon size={14} weight="fill" className="shrink-0" aria-hidden />
            Notes are written by AI
          </p>
        </div>
      )}

      {(arrivals.length > 0 || checklists.length > 0) && (
        <div className="mt-2 grid items-start gap-2 lg:grid-cols-2">
          {arrivals.map((block, index) => (
            <section
              key={index}
              aria-label="Arrivals"
              className="min-w-0 rounded-3xl bg-neutral-100 p-5 text-neutral-900"
            >
              <h2 className="m-0 mb-3 text-[22px] font-extrabold text-ink">Arrivals</h2>
              <Arrivals flights={block.items} allItems={items} />
            </section>
          ))}
          {checklists.map((block, index) => (
            <section
              key={index}
              aria-label={block.title}
              className="min-w-0 rounded-3xl bg-ink-raised p-5"
            >
              <h2 className="m-0 mb-2 text-[22px] font-extrabold break-words">{block.title}</h2>
              <ul className="m-0 list-none p-0">
                {block.entries.map((entry, entryIndex) => (
                  <li key={entryIndex}>
                    <Note>{entry}</Note>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
