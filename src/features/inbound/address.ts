import { plainSlug, randomSuffix, slugify } from "@/features/trips/slug";

/** Trip mail arrives on its own domain; Cloudflare's catch-all hands all of it to the Worker. */
export const INBOUND_DOMAIN = "celtivo.space";

const TOKEN_LENGTH = 8;
/** The most characters allowed before the "@"; mail servers refuse longer addresses. */
const MAX_LOCAL_LENGTH = 64;
const MAX_TRAVELLER_LENGTH = 20;
const TOKEN_PATTERN = new RegExp(`^[a-z0-9]{${TOKEN_LENGTH}}$`);

/** The secret part of an address. Separate from the URL slug so it can be rotated. */
export function inboundToken(): string {
  return randomSuffix(TOKEN_LENGTH);
}

/**
 * "Ski Trip 2027" + "7hd2kq9x" + "Sam" → "ski-trip-2027-sam-7hd2kq9x@celtivo.space". Long names
 * are cut short, which is safe because only the token is ever looked up.
 */
export function inboundAddress(tripName: string, token: string, travellerName = ""): string {
  const traveller = shorten(plainSlug(travellerName), MAX_TRAVELLER_LENGTH);
  const ending = [traveller, token].filter(Boolean).join("-");
  const trip = shorten(slugify(tripName), MAX_LOCAL_LENGTH - ending.length - 1);
  return `${trip}-${ending}@${INBOUND_DOMAIN}`;
}

const shorten = (slug: string, length: number) => slug.slice(0, length).replace(/-$/, "");

/**
 * The token from a recipient address, or null if it isn't a trip address. Only the part after
 * the last "-" counts: the names are there to reassure the sender, so renaming a trip (or a
 * mistyped name) doesn't break the address.
 */
export function tokenFromAddress(address: string): string | null {
  const [local, domain, ...rest] = address.trim().toLowerCase().split("@");
  if (!local || domain !== INBOUND_DOMAIN || rest.length > 0) return null;
  const token = local.slice(local.lastIndexOf("-") + 1);
  return TOKEN_PATTERN.test(token) ? token : null;
}
