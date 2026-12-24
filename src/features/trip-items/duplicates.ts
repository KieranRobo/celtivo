import type { TripItemCategory } from "./schema";

// Several people forward the same confirmation, so an item is matched against those that came
// from other emails. Items within one email never match each other: a package can hold two
// stays under one reference.

export type Matchable = {
  category: TripItemCategory;
  reference: string | null;
  title: string;
  /** When it starts, as printed. A flight has one for each leg. */
  starts: string[];
};

/**
 * The positions in `incoming` of items the trip already has: same reference and category. When
 * several could match, the date and then the title decide, and each existing item is used once.
 *
 * Two dates that disagree aren't a match. A return ticket sent separately, or a rescheduled
 * booking, would otherwise vanish without a word; it's added, and `duplicateNote` flags it.
 */
export function alreadyOnTrip(incoming: Matchable[], existing: Matchable[]): Set<number> {
  const pairs = incoming.flatMap((item, index) =>
    existing.flatMap((candidate, candidateIndex) => {
      if (item.category !== candidate.category || !sameReference(item, candidate)) return [];
      if (datesDisagree(item, candidate)) return [];
      const score = (shareDate(item, candidate) ? 2 : 0) + titleLikeness(item, candidate);
      return [{ index, candidateIndex, score }];
    }),
  );
  pairs.sort((a, b) => b.score - a.score);

  const matched = new Set<number>();
  const used = new Set<number>();
  for (const { index, candidateIndex } of pairs) {
    if (matched.has(index) || used.has(candidateIndex)) continue;
    matched.add(index);
    used.add(candidateIndex);
  }
  return matched;
}

/**
 * Why two items from different emails may be the same thing, in words for the group; null when
 * they aren't. These are only ever flagged, never merged.
 */
export function duplicateNote(a: Matchable, b: Matchable): string | null {
  if (a.category !== b.category) return null;
  if (a.reference && b.reference) {
    return sameReference(a, b) && datesDisagree(a, b)
      ? "Same booking as another item, but on a different date"
      : null;
  }
  return sameStart(a, b) ? "May be the same as another item" : null;
}

function sameReference(a: Matchable, b: Matchable): boolean {
  const key = (reference: string | null) =>
    reference?.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase() ?? "";
  return key(a.reference) !== "" && key(a.reference) === key(b.reference);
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
