import type { SharedTripItem } from "@/features/trip-items/schema";

import { FALLBACK_TITLES, itemsShown, type Hide } from "./check";
import { missingReturns } from "./flights";
import type { Block, Plan } from "./schema";

/** A hash of what each item says, by item id (see repository.ts). */
export type ItemHashes = Record<string, string>;

/** A plan and the items it was made from. */
export type SavedPlan = { plan: Plan; itemHashes: ItemHashes };

/** A block with its items' current facts, ready to show. */
export type BlockView =
  | { type: "alert"; text: string; itemIds: string[] }
  | { type: "arrivals"; items: SharedTripItem[] }
  | { type: "stay"; item: SharedTripItem; note: string | null }
  | { type: "timeline"; title: string; items: SharedTripItem[] }
  | { type: "card"; item: SharedTripItem; detailLabels: string[]; note: string | null }
  | { type: "checklist"; title: string; entries: string[] };

export type TripPageView = {
  headline: string | null;
  /** Gaps our code found, in words. Never Claude's. */
  gaps: string[];
  blocks: BlockView[];
  /** Everything on the trip, which the blocks look for one another's flights in. */
  items: SharedTripItem[];
};

/**
 * The part of a saved plan that still holds. Blocks lose items that are gone. When an item changed
 * or went, alerts and checklist entries about it go too. Notes can mention any item without saying
 * which, so they all wait for the next plan. A new item only takes away the headline, which may say
 * that something is still to book.
 */
export function stillTrue(
  { plan, itemHashes }: SavedPlan,
  items: SharedTripItem[],
  current: ItemHashes,
): Plan {
  const byId = new Map(items.map((item) => [item.id, item]));
  const isSame = (id: string) => byId.has(id) && itemHashes[id] === current[id];
  const allSame = Object.keys(itemHashes).every(isSame);

  const blocks = plan.blocks.flatMap((block): Block[] => {
    switch (block.type) {
      case "alert":
        return block.itemIds.every(isSame) ? [block] : [];
      case "arrivals": {
        const itemIds = block.itemIds.filter((id) => byId.get(id)?.category === "flight");
        return itemIds.length > 0 ? [{ ...block, itemIds }] : [];
      }
      case "timeline": {
        const itemIds = block.itemIds.filter((id) => byId.has(id));
        const title = block.itemIds.every(isSame) ? block.title : FALLBACK_TITLES.timeline;
        return itemIds.length > 0 ? [{ ...block, title, itemIds }] : [];
      }
      case "stay":
        if (byId.get(block.itemId)?.category !== "stay") return [];
        return [{ ...block, note: allSame ? block.note : null }];
      case "card":
        return byId.has(block.itemId) ? [{ ...block, note: allSame ? block.note : null }] : [];
      case "checklist": {
        const entries = block.entries.filter(({ itemIds }) =>
          itemIds.length > 0 ? itemIds.every(isSame) : allSame,
        );
        const title = allSame ? block.title : FALLBACK_TITLES.checklist;
        return entries.length > 0 ? [{ ...block, title, entries }] : [];
      }
    }
  });
  const nothingNew = items.every((item) => item.id in itemHashes);
  return { headline: allSame && nothingNew ? plan.headline : null, blocks };
}

/** The page: the plan's order and words, with every fact from the items as they are now. */
export function buildView(
  saved: SavedPlan,
  items: SharedTripItem[],
  current: ItemHashes,
  hide: Hide,
): TripPageView {
  const plan = stillTrue(saved, items, current);
  const byId = new Map(items.map((item) => [item.id, item]));
  const pick = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  // Checked when it was saved, but a code can arrive later in another booking.
  const say = (text: string | null) => text && hide(text);

  const blocks = plan.blocks.map((block): BlockView => {
    switch (block.type) {
      case "alert":
        return { type: "alert", text: hide(block.text), itemIds: block.itemIds };
      case "arrivals":
        return { type: "arrivals", items: pick(block.itemIds) };
      case "timeline":
        return { type: "timeline", title: hide(block.title), items: pick(block.itemIds) };
      case "stay":
        return { type: "stay", item: byId.get(block.itemId)!, note: say(block.note) };
      case "card": {
        const { detailLabels, note } = block;
        return { type: "card", item: byId.get(block.itemId)!, detailLabels, note: say(note) };
      }
      case "checklist": {
        const entries = block.entries.map((entry) => hide(entry.text));
        return { type: "checklist", title: hide(block.title), entries };
      }
    }
  });

  const shown = new Set(plan.blocks.flatMap(itemsShown));
  const leftOver = items.filter((item) => !shown.has(item.id));
  if (leftOver.length > 0) {
    blocks.push({ type: "timeline", title: "Also on this trip", items: leftOver });
  }
  return { headline: say(plan.headline), gaps: findGaps(items), blocks, items };
}

/** What's missing, worked out by code: left to Claude, it was mentioned in 1 plan of 10. */
export function findGaps(items: SharedTripItem[]): string[] {
  return missingReturns(items).map((name) => `${name} has no return flight yet`);
}
