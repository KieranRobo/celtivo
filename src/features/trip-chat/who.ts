import {
  isUnsaid,
  whoOf,
  type KnownNames,
  type Person,
  type WhoIsOn,
} from "@/features/trip-items/who";

// Who a plan told to the chat is for. Claude gives the names it was told, with the writer's own for "I", and
// none for "we" (see prompt.ts). None can also mean that nobody said, so the message itself settles that.

/** The trip's people, and whose the names on its bookings are. */
export type Going = { travellers: Person[]; known: KnownNames };

/** Longer than this it's likely to be pasted, and "we look forward to seeing you" is the hotel's "we". */
const MAX_OWN_WORDS = 400;
/** Not "US", the country. */
const GROUP = /\b([Ww]e|WE|[Uu]s|[Oo]urs?|OUR|[Ll]et['’]s|[Ee]very(one|body))\b/;
const NOT_ALL =
  /\b(except|apart from|without|but not|not (all|every\w+)|(some|most|half|one|two|three|four|five|both|\d+) of us)\b/i;

const saysEveryone = (message: string) =>
  message.length <= MAX_OWN_WORDS && GROUP.test(message) && !NOT_ALL.test(message);

/**
 * Who someone said it's for, or null when they didn't or a name can't be placed: then the trip asks. Unlike a
 * booking, one name is enough here, because nobody tells the chat who paid.
 */
export function whoSaid(
  people: string[],
  message: string,
  { travellers, known }: Going,
): WhoIsOn | null {
  if (people.length === 0) return saysEveryone(message) ? "everyone" : null;
  // A flight's names are the people on it, and so are these.
  const { on } = whoOf({ category: "flight", people }, undefined, travellers, known);
  return isUnsaid(on) ? null : on;
}
