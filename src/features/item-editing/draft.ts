import type { ReviewItem } from "@/features/extraction/items/schema";
import { changedFields } from "@/features/trip-items/changed-fields";
import { sameWho, type ItemWho } from "@/features/trip-items/who";

import type { Kept } from "./schema";

/** The form as it stands. Held above the board, so nothing that happens to the page can lose it. */
export type Draft = { version: number; item: ReviewItem; kept: Kept; who: ItemWho };

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const isChanged = (opened: Draft, draft: Draft) =>
  changedFields(opened.item, draft.item).length > 0 ||
  !isSame(opened.kept, draft.kept) ||
  !sameWho(opened.who.on, draft.who.on);

/** What each field is called when talking to people. */
export const NAMES: Record<string, string> = {
  category: "type",
  kind: "kind",
  title: "title",
  provider: "who it's booked with",
  reference: "booking reference",
  startsLocal: "start",
  endsLocal: "end",
  timeZone: "time zone",
  endTimeZone: "time zone where it ends",
  location: "place",
  endLocation: "where it goes to",
  people: "people",
  details: "details",
  privateDetails: "private details",
  price: "price",
  summary: "summary",
  segments: "flights",
  who: "who it's for",
};

/**
 * Puts someone's changes on top of a version saved while they were typing. Fields they left alone take
 * the newer value. `both` names those that each of them changed, where theirs would replace the other's.
 */
export function rebase(
  opened: Draft,
  mine: Draft,
  latest: Draft,
): { draft: Draft; both: string[]; isPrivateReset: boolean } {
  const myFields = changedFields(opened.item, mine.item);
  const theirFields = changedFields(opened.item, latest.item);
  const both = new Set(myFields.filter((field) => theirFields.includes(field)));

  const item = { ...latest.item } as Record<string, unknown>;
  for (const field of myFields) item[field] = (mine.item as Record<string, unknown>)[field];

  const isMine = (field: "reference" | "price") => {
    const isTouched =
      myFields.includes(field) ||
      (opened.kept[field] && !mine.kept[field]); /* replaced or cleared */
    if (isTouched && opened.kept[field] !== latest.kept[field]) both.add(field);
    return isTouched;
  };
  const isWhoMine = !sameWho(opened.who.on, mine.who.on);
  if (isWhoMine && !sameWho(opened.who.on, latest.who.on)) both.add("who");
  // Stored private details are known only by their place, which may not hold the same one now.
  const isPrivateReset = !isSame(opened.kept.privateDetails, mine.kept.privateDetails);
  return {
    draft: {
      version: latest.version,
      item: item as ReviewItem,
      kept: {
        reference: !isMine("reference") && latest.kept.reference,
        price: !isMine("price") && latest.kept.price,
        privateDetails: latest.kept.privateDetails,
      },
      who: isWhoMine ? { ...latest.who, on: mine.who.on } : latest.who,
    },
    both: [...both].map((field) => NAMES[field] ?? field),
    isPrivateReset,
  };
}
