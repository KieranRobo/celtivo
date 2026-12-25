import type { BookingName, Person, WhoIsOn } from "./who";

// Who a plan is for, in words. The reader is "you", and comes first.

/** Longer lists than this are shortened. */
const NAMES_SHOWN = 3;
/** With this many missing or fewer, a longer list says who isn't on it instead. */
const EXCEPTIONS_SHOWN = 2;

/** "You and Gwen", "Everyone except Jimmy", or null when nobody has said. */
export function whoLabel(on: WhoIsOn, travellers: Person[], youId?: string | null): string | null {
  if (on === "everyone") return "Everyone";
  const names = (isListed: (id: string) => boolean) => [
    ...travellers.filter(({ id }) => isListed(id) && id === youId).map(() => "you"),
    ...travellers.filter(({ id }) => isListed(id) && id !== youId).map(({ name }) => name),
  ];
  const going = names((id) => on.includes(id));
  const missing = names((id) => !on.includes(id));
  if (going.length === 0) return null;
  if (going.length === 1) return going[0] === "you" ? "Just you" : going[0];
  if (going.length <= NAMES_SHOWN) return capitalised(listed(going));
  if (missing.length > 0 && missing.length <= EXCEPTIONS_SHOWN) {
    return `Everyone except ${listed(missing)}`;
  }
  return capitalised(`${going[0]}, ${going[1]} and ${going.length - 2} others`);
}

/** "Sam", "Sam and Jo" or "Sam, Jo and Max" */
export const listed = (names: string[]): string =>
  names.length < 2 ? names.join() : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** Only our own "you" is in lower case. A name keeps the way it's written. */
const capitalised = (label: string) => label.replace(/^you\b/, "You");

/** The label inside a sentence: "you and Gwen". A name keeps its capital. */
export const inSentence = (label: string): string =>
  label.replace(/^(You|Just you|Everyone)\b/, (word) => word.toLowerCase());

/** What the names on a booking tell us, for someone choosing who it's for. */
export function namesHint(names: BookingName[]): string {
  if (names.length === 0) return "The booking doesn't name anyone.";
  return `The booking ${names.length === 1 ? "only names" : "names"} ${listed(names.map(({ name }) => name))}.`;
}
