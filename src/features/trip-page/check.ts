import type { SharedTripItem } from "@/features/trip-items/schema";
import { hideMoney } from "@/features/trip-items/secrets";

import type { Block, Plan, RawPlan } from "./schema";

/** Hides the trip's private values in a text (see trip-items/secrets.ts). */
export type Hide = (text: string) => string;

export type CheckedPlan = {
  plan: Plan;
  /** What was wrong with Claude's answer, for the log. Holds no text from it. */
  issues: string[];
  /** Items no block shows. The page lists them under "Also on this trip". */
  leftOut: string[];
};

/** What a block is called when Claude's own title can't be used. */
export const FALLBACK_TITLES = { timeline: "Plans", checklist: "Don't forget" };

const CLOCK_TIME =
  /\b\d{1,2}[:.h]\d{2}\b|\b\d{1,2}\s?[ap]\.?m\b|\bo['’]clock\b|\b(?:noon|midday|midnight)\b/iu;

const COUNT = "(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|\\d+|a few|a couple of)";
const PERIOD = "(?:days?|weeks?|months?)";
/** "Tomorrow", "in two days", "six weeks to go": true when written, wrong by the time it's read. */
const COUNTED_FROM_TODAY = new RegExp(
  `\\b(?:today|tonight|tomorrow|yesterday)\\b|\\bin (?:just |under |about |over )?${COUNT} ${PERIOD}\\b|\\b${PERIOD} (?:to go|away|left|from now)\\b`,
  "iu",
);

/**
 * Checks Claude's plan against the items it was given. Structured outputs guarantee its shape, not
 * its sense: blocks pointing at the wrong thing go, and so does any text holding a fact that belongs
 * to the database, because it would go stale when the booking changes.
 */
export function checkPlan(raw: RawPlan, items: SharedTripItem[], hide: Hide): CheckedPlan {
  const byId = new Map(items.map((item) => [item.id, item]));
  const issues: string[] = [];
  const factIn = factFinder(items, hide);

  const usable = (text: string | null, where: string): string | null => {
    const trimmed = text?.trim();
    if (!trimmed) return null;
    const fact = factIn(trimmed);
    if (fact) issues.push(`${fact} in ${where}`);
    return fact ? null : trimmed;
  };
  const known = (ids: string[], where: string): string[] => {
    const found = [...new Set(ids)].filter((id) => byId.has(id));
    if (ids.some((id) => !byId.has(id))) issues.push(`unknown item in ${where}`);
    return found;
  };
  const isA = (id: string, category: SharedTripItem["category"], where: string) => {
    if (byId.get(id)?.category === category) return true;
    issues.push(`${byId.get(id)?.category} item in ${where}`);
    return false;
  };

  const blocks = raw.blocks.flatMap((block): Block[] => {
    switch (block.type) {
      case "alert": {
        const text = usable(block.text, "alert");
        const itemIds = known(block.itemIds, "alert");
        // Without all its items there's no telling when it stops being true.
        const isWhole = itemIds.length > 0 && block.itemIds.every((id) => byId.has(id));
        return text && isWhole ? [{ ...block, text, itemIds }] : [];
      }
      case "arrivals": {
        const itemIds = known(block.itemIds, "arrivals").filter((id) =>
          isA(id, "flight", "arrivals"),
        );
        return itemIds.length > 0 ? [{ ...block, itemIds }] : [];
      }
      case "timeline": {
        const itemIds = known(block.itemIds, "timeline");
        const title = usable(block.title, "timeline title") ?? FALLBACK_TITLES.timeline;
        return itemIds.length > 0 ? [{ ...block, title, itemIds }] : [];
      }
      case "stay": {
        const [itemId] = known([block.itemId], "stay");
        if (!itemId || !isA(itemId, "stay", "stay")) return [];
        return [{ ...block, note: usable(block.note, "stay note") }];
      }
      case "card": {
        const [itemId] = known([block.itemId], "card");
        if (!itemId) return [];
        const labels = new Set(byId.get(itemId)!.details.map((detail) => detail.label));
        const detailLabels = [...new Set(block.detailLabels)].filter((label) => labels.has(label));
        return [{ ...block, detailLabels, note: usable(block.note, "card note") }];
      }
      case "checklist": {
        const entries = block.entries.flatMap((entry) => {
          const text = usable(entry.text, "checklist");
          const itemIds = known(entry.itemIds, "checklist");
          return text && (itemIds.length > 0 || entry.itemIds.length === 0)
            ? [{ text, itemIds }]
            : [];
        });
        const title = usable(block.title, "checklist title") ?? FALLBACK_TITLES.checklist;
        return entries.length > 0 ? [{ ...block, title, entries }] : [];
      }
    }
  });

  const shown = new Set(blocks.flatMap(itemsShown));
  return {
    plan: { headline: usable(raw.headline, "headline"), blocks },
    issues,
    leftOut: items.filter((item) => !shown.has(item.id)).map((item) => item.id),
  };
}

/** The items a block displays. Alerts and checklists only mention theirs. */
export function itemsShown(block: Block): string[] {
  switch (block.type) {
    case "arrivals":
    case "timeline":
      return block.itemIds;
    case "stay":
    case "card":
      return [block.itemId];
    case "alert":
    case "checklist":
      return [];
  }
}

/** Finds text that states a fact only the database should. */
function factFinder(items: SharedTripItem[], hide: Hide): (text: string) => string | null {
  const flightNumbers = items
    .flatMap((item) => item.legs.map((leg) => leg.flightNumber))
    .flatMap(
      (number) =>
        /^([A-Z0-9]{2})(\d+[A-Z]?)$/
          .exec(number ?? "")
          ?.slice(1, 3)
          .join("\\s?") ?? [],
    );
  const flightNumber =
    flightNumbers.length > 0 ? new RegExp(`\\b(?:${flightNumbers.join("|")})\\b`, "i") : null;
  // A place name is fine in a note. A location with a number in it is an address.
  const addresses = items.flatMap(({ location }) =>
    location && /\d/.test(location) ? location : [],
  );

  return (text) => {
    if (CLOCK_TIME.test(text)) return "clock time";
    if (COUNTED_FROM_TODAY.test(text)) return "count from today";
    if (hideMoney(text) !== text) return "price";
    if (hide(text) !== text) return "private value";
    if (flightNumber?.test(text)) return "flight number";
    if (addresses.some((address) => text.includes(address))) return "address";
    return null;
  };
}
