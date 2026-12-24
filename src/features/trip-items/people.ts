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
