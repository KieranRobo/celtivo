export const EXAMPLE_TRIP_NAME = "Ski Trip 2027";

const SUFFIX_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** "Ski Trip 2027" → "ski-trip-2027". Falls back to the example's slug. */
export function slugify(name: string): string {
  return plainSlug(name) || "ski-trip-2027";
}

/** Like slugify, but empty when no letter or digit survives, as with a name in Cyrillic. */
export function plainSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** `length` random lowercase letters and digits ("k3x9q"). */
export function randomSuffix(length: number): string {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(length)),
    (byte) => SUFFIX_ALPHABET[byte % SUFFIX_ALPHABET.length],
  ).join("");
}

/** A trip's URL slug: its name plus five random characters ("ski-trip-2027-k3x9q"). */
export function tripSlug(name: string): string {
  return `${slugify(name)}-${randomSuffix(5)}`;
}

/** The trip's display title: what the organiser typed, or the example. */
export function tripTitle(name: string): string {
  return name.trim() || EXAMPLE_TRIP_NAME;
}
