import { isHire } from "@/features/trip-board/kinds";

import { directionBetween, type Travelled } from "./direction";
import type { TripItemCategory } from "./schema";

// Several people forward the same confirmation, so an item is matched against those that came
// from elsewhere. Items within one email or upload never match each other: a package can hold two
// stays under one reference.

export type Matchable = {
  category: TripItemCategory;
  /** "ski hire", "flight": what `isHire` goes by, with the title. */
  kind: string;
  reference: string | null;
  title: string;
  /** When it starts, as printed. A flight has one for each leg. */
  starts: string[];
};

/**
 * The positions in `incoming` of items the trip already has, each with the position in `existing` of
 * the one it matches: same reference and category. When
 * several could match, the date and then the title decide, and each existing item is used once.
 *
 * Two dates that disagree aren't a match. A return ticket sent separately, or a rescheduled
 * booking, would otherwise vanish without a word; it's added, and `possibleDuplicate` flags it if need be.
 */
export function alreadyOnTrip(incoming: Matchable[], existing: Matchable[]): Map<number, number> {
  const pairs = incoming.flatMap((item, index) =>
    existing.flatMap((candidate, candidateIndex) => {
      if (item.category !== candidate.category || !sameReference(item, candidate)) return [];
      if (datesDisagree(item, candidate)) return [];
      const score = (shareDate(item, candidate) ? 2 : 0) + titleLikeness(item, candidate);
      return [{ index, candidateIndex, score }];
    }),
  );
  return bestPairs(pairs);
}

/**
 * The positions in `read` of what an email said before, on reading it again, each with its position in
 * `before`. It's the same email, so less will do than between two: the wording, a category or a
 * misread date can change from one reading to the next. `before` must hold everything it yielded, or what's
 * left would be taken for the wrong one.
 */
export function readBefore(read: Matchable[], before: Matchable[]): Map<number, number> {
  const pairs = read.flatMap((item, index) =>
    before.flatMap((candidate, candidateIndex) => {
      const isSameCategory = item.category === candidate.category;
      const likeness = titleLikeness(item, candidate);
      const isSame = isSameCategory
        ? likeness >= 0.5 ||
          sameStart(item, candidate) ||
          (sameReference(item, candidate) && !datesDisagree(item, candidate))
        : likeness >= 0.5 && shareDate(item, candidate);
      if (!isSame) return [];
      const score =
        (sameReference(item, candidate) ? 1 : 0) +
        (shareDate(item, candidate) ? 2 : 0) +
        (sameStart(item, candidate) ? 1 : 0) +
        (isSameCategory ? 1 : 0) +
        2 * likeness;
      return [{ index, candidateIndex, score }];
    }),
  );
  return bestPairs(pairs);
}

/** Takes the best matches first, using each side once. */
function bestPairs(
  pairs: { index: number; candidateIndex: number; score: number }[],
): Map<number, number> {
  pairs.sort((a, b) => b.score - a.score);
  const matched = new Map<number, number>();
  const used = new Set<number>();
  for (const { index, candidateIndex } of pairs) {
    if (matched.has(index) || used.has(candidateIndex)) continue;
    matched.set(index, candidateIndex);
    used.add(candidateIndex);
  }
  return matched;
}

/**
 * The positions in `existing` of items an uploaded one may repeat, likeliest first. Look-alike
 * characters in the reference count as equal, since images are easily misread. These are offered
 * to the uploader, who decides.
 */
export function likelyMatches(item: Matchable, existing: Matchable[]): number[] {
  return existing
    .flatMap((candidate, index) =>
      mayBeSame(item, candidate) || isUndatedRepeat(item, candidate) ? [{ candidate, index }] : [],
    )
    .sort((a, b) => titleLikeness(item, b.candidate) - titleLikeness(item, a.candidate))
    .map(({ index }) => index);
}

/** With no date to go by, such as a door code in a chat, a similar title is worth asking about. */
function isUndatedRepeat(a: Matchable, b: Matchable): boolean {
  const canCompare = (a.reference && b.reference) || (a.starts.length > 0 && b.starts.length > 0);
  return (
    a.category === b.category &&
    !canCompare &&
    isHire(a) === isHire(b) &&
    titleLikeness(a, b) >= 0.5
  );
}

function mayBeSame(a: Matchable, b: Matchable): boolean {
  if (a.category !== b.category) return false;
  if (a.reference && b.reference) return similarReference(a, b) && !datesDisagree(a, b);
  // Skis are picked up the day the skiing starts, and both are activities. Hire isn't what it's for.
  return isHire(a) === isHire(b) && sameStart(a, b);
}

export type PossibleDuplicate = {
  /** Why, in words for the group. */
  note: string;
  /**
   * What that was decided from, the same whichever item comes first. Someone who says the two are fine
   * says so about this, so it holds only what matters: a new title doesn't bring the warning back, and a new
   * date does. It holds the references: never send it to a browser, and hash it to store it.
   */
  basis: string;
};

/**
 * Whether two items from different emails or uploads may be the same thing; null when they aren't. These are
 * only ever flagged, never merged.
 *
 * One reference on two dates is a changed booking, or the way there and the way back. Only journeys that
 * clearly go opposite ways are taken for the second.
 */
export function possibleDuplicate(
  a: Matchable & Travelled,
  b: Matchable & Travelled,
): PossibleDuplicate | null {
  const basis = (reason: string[], startOf = (start: string) => start) => {
    const items = [a, b].map((item) =>
      JSON.stringify([item.category, referenceKey(item), item.starts.map(startOf).sort()]),
    );
    return JSON.stringify([...reason, ...items.sort()]);
  };
  if (a.category === b.category && sameReference(a, b)) {
    if (!datesDisagree(a, b)) return null;
    const direction = directionBetween(a, b);
    if (direction === "opposite") return null;
    return {
      note: "Same booking as another item, but on a different date",
      basis: basis(["other-date", direction], (start) => start.slice(0, 10)),
    };
  }
  return mayBeSame(a, b)
    ? { note: "May be the same as another item", basis: basis(["same-start"]) }
    : null;
}

function sameReference(a: Matchable, b: Matchable): boolean {
  const [x, y] = [referenceKey(a), referenceKey(b)];
  return x !== "" && x === y;
}

/** The same once O and 0, and I and 1, are treated as one. */
function similarReference(a: Matchable, b: Matchable): boolean {
  const [x, y] = [a, b].map((item) => referenceKey(item).replaceAll("O", "0").replaceAll("I", "1"));
  return x !== "" && x === y;
}

function referenceKey({ reference }: Matchable): string {
  return reference?.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase() ?? "";
}

function shareDate(a: Matchable, b: Matchable): boolean {
  return a.starts.some((x) => b.starts.some((y) => x.slice(0, 10) === y.slice(0, 10)));
}

function datesDisagree(a: Matchable, b: Matchable): boolean {
  return a.starts.length > 0 && b.starts.length > 0 && !shareDate(a, b);
}

/** Compared as precisely as both allow: a date with no time matches any time that day. */
function sameStart(a: Matchable, b: Matchable): boolean {
  return a.starts.some((x) =>
    b.starts.some((y) => {
      const length = Math.min(x.length, y.length);
      return x.slice(0, length) === y.slice(0, length);
    }),
  );
}

/** The share of words two titles have in common, from 0 to 1. */
function titleLikeness(a: Matchable, b: Matchable): number {
  const words = (title: string) =>
    new Set(
      title
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? [],
    );
  const [x, y] = [words(a.title), words(b.title)];
  const shared = [...x].filter((word) => y.has(word)).length;
  return shared / Math.max(new Set([...x, ...y]).size, 1);
}
