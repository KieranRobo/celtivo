const TITLES = new Set(["mr", "mrs", "ms", "miss", "mx", "mstr", "master", "dr", "chd", "inf"]);

/** "SMITH/SAM MR" → "Sam Smith". Names not written the way airlines do are left alone. */
export function displayName(nameAsWritten: string): string {
  const airline = /^([^/]+)\/([^/]+)$/.exec(nameAsWritten.trim());
  if (!airline) return nameAsWritten.trim();
  const given = airline[2].split(/\s+/).filter((word) => word && !isTitle(word));
  return [...given, airline[1].trim()].map(titleCase).join(" ");
}

/**
 * Whether two names as written could be one person: the same first and last name, however they're
 * ordered or accented. A missing surname or a bare initial matches, because the cost of a wrong
 * match is a gap we don't mention, and the cost of a missed one is telling someone they have no
 * flight home when they do.
 */
export function maybeSamePerson(a: string, b: string): boolean {
  const [one, two] = [nameParts(a), nameParts(b)];
  if (one.length === 0 || two.length === 0) return false;
  if (!sameWord(one[0], two[0])) return false;
  return one.length === 1 || two.length === 1 || one.at(-1) === two.at(-1);
}

/** Each person once, though "Sam" and "Sam Smith" may both be there. */
export function distinctPeople(names: string[]): string[] {
  const people: string[] = [];
  for (const name of names) {
    if (!people.some((known) => maybeSamePerson(known, name))) people.push(name);
  }
  return people;
}

/**
 * The traveller a name on a booking belongs to, or null unless there's exactly one it can be. The
 * first name has to be written out and the same: "J Smith" isn't enough for James, and nobody is told that
 * James is Jimmy.
 */
export function travellerNamed(nameAsWritten: string, travellers: string[]): string | null {
  const [first = ""] = nameParts(nameAsWritten);
  if (first.length < 2) return null;
  const matches = travellers.filter(
    (traveller) =>
      (nameParts(traveller)[0] ?? "").length > 1 && maybeSamePerson(nameAsWritten, traveller),
  );
  return matches.length === 1 ? matches[0] : null;
}

/**
 * What a name is remembered by for a trip: the first and last name, so that "SMITH/JAMES ALAN MR" and
 * "James Smith" are one.
 */
export function bookingNameKey(nameAsWritten: string): string {
  const parts = nameParts(nameAsWritten);
  return [...new Set([parts.at(0), parts.at(-1)])].join(" ");
}

function sameWord(a: string, b: string): boolean {
  // Airlines often run the title into the name: "SMITH/SAMMR".
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length === 1) return long.startsWith(short);
  return short === long || (long.startsWith(short) && TITLES.has(long.slice(short.length)));
}

function nameParts(name: string): string[] {
  return displayName(name)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((word) => word && !TITLES.has(word));
}

const isTitle = (word: string) => TITLES.has(word.toLowerCase().replace(".", ""));

function titleCase(name: string): string {
  if (name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/(?<!\p{L})\p{L}/gu, (letter) => letter.toUpperCase());
}
