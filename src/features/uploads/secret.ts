// The secret that shows an upload is this browser's. There are no accounts yet, so it's the only
// thing keeping references and door codes from everyone else with the trip link. The server stores
// a hash of it, and it's sent as a header, never in a URL.

const keyFor = (slug: string) => `celtivo-uploads:${slug}`;

/** Used when the browser won't store anything; it lasts until the page closes. */
const inMemory = new Map<string, string>();

export function savedSecret(slug: string): string | null {
  try {
    return localStorage.getItem(keyFor(slug)) ?? inMemory.get(slug) ?? null;
  } catch {
    return inMemory.get(slug) ?? null;
  }
}

/** This browser's secret for a trip, made on its first upload. */
export function ensureSecret(slug: string): string {
  const saved = savedSecret(slug);
  if (saved) return saved;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const secret = btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  inMemory.set(slug, secret);
  try {
    localStorage.setItem(keyFor(slug), secret);
  } catch {
    // Private mode or full storage: the copy in memory does for now.
  }
  return secret;
}

/** Like crypto.randomUUID, which browsers only offer on HTTPS. */
export function newUploadId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
