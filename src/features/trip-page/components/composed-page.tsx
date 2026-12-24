import { SparkleIcon, WarningCircleIcon } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

import { TimelineDays } from "@/features/trip-items/components/trip-timeline";

import type { BlockView, TripPageView } from "../view";
import { Arrivals } from "./arrivals";
import { ItemCard, StayCard } from "./item-card";
import { Note } from "./note";

/** The trip's page as Claude arranged it. Its words are notes; every fact is from the database. */
export function ComposedPage({ page }: { page: TripPageView }) {
  const { headline, gaps, blocks } = page;
  return (
    <div className="mt-10 flex flex-col gap-9">
      {(headline || gaps.length > 0 || hasNotes(blocks)) && (
        <div>
          {headline && (
            <p className="m-0 mb-2 text-[20px] leading-[1.3] tracking-[-0.01em] break-words text-neutral-900">
              {headline}
            </p>
          )}
          {(headline || hasNotes(blocks)) && (
            <p className="m-0 flex items-center gap-1.5 text-xs text-neutral-600">
              <SparkleIcon size={14} className="shrink-0 text-accent-600" aria-hidden />
              Notes are written by AI
            </p>
          )}
          {gaps.length > 0 && <Gaps gaps={gaps} />}
        </div>
      )}
      {withKeys(blocks).map(({ key, block }) => (
        <BlockSection key={key} block={block} page={page} />
      ))}
    </div>
  );
}

/** Keys by content, so a block that only moves stays the same element, with its details open. */
function withKeys(blocks: BlockView[]): { key: string; block: BlockView }[] {
  const seen = new Map<string, number>();
  return blocks.map((block) => {
    const name = "item" in block ? block.item.id : "title" in block ? block.title : "";
    const key = `${block.type}-${name}`;
    const nth = seen.get(key) ?? 0;
    seen.set(key, nth + 1);
    return { key: `${key}-${nth}`, block };
  });
}

function BlockSection({ block, page }: { block: BlockView; page: TripPageView }) {
  switch (block.type) {
    case "alert":
      return (
        <section
          aria-label="Worth sorting out"
          data-live="alert"
          className="flex gap-3 rounded-control border border-accent-400 bg-accent-200 px-4 py-3.5"
        >
          <WarningCircleIcon size={20} className="mt-px shrink-0 text-accent-700" aria-hidden />
          <p className="m-0 min-w-0 text-[15px] leading-[1.45] break-words text-accent-900">
            {block.text}
          </p>
        </section>
      );
    case "arrivals":
      return (
        <Section title="Arrivals">
          <Arrivals flights={block.items} allItems={page.items} />
        </Section>
      );
    case "stay":
      return <StayCard item={block.item} note={block.note} />;
    case "timeline":
      return (
        <Section title={block.title}>
          <TimelineDays items={block.items} />
        </Section>
      );
    case "card":
      return <ItemCard item={block.item} detailLabels={block.detailLabels} note={block.note} />;
    case "checklist":
      return (
        <Section title={block.title}>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {block.entries.map((entry, index) => (
              <li key={index}>
                <Note>{entry}</Note>
              </li>
            ))}
          </ul>
        </Section>
      );
  }
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="m-0 mb-3 text-[17px] leading-[1.3] break-words text-neutral-900">{title}</h2>
      {children}
    </section>
  );
}

function Gaps({ gaps }: { gaps: string[] }) {
  return (
    <section
      aria-label="Still missing"
      className="mt-5 rounded-control border border-dashed border-neutral-400 px-4 py-3"
    >
      <h2 className="m-0 mb-1 text-[13px] font-normal tracking-normal text-neutral-600">
        Still missing
      </h2>
      <ul className="m-0 list-none p-0 text-[15px] leading-[1.45] break-words text-neutral-900">
        {gaps.map((gap) => (
          <li key={gap}>{gap}</li>
        ))}
      </ul>
    </section>
  );
}

function hasNotes(blocks: BlockView[]): boolean {
  return blocks.some(
    (block) =>
      block.type === "alert" || block.type === "checklist" || ("note" in block && block.note),
  );
}
