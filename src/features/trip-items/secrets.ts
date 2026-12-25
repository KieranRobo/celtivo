import type { Detail, Price } from "./schema";

/** What must never appear in text the whole group reads. */
export type Secrets = {
  references: (string | null)[];
  privateValues: string[];
  prices?: (Price | null)[];
};

const HIDDEN = "[hidden]";

/**
 * Returns a function that hides the given values wherever they turn up in a text. The prompt
 * forbids putting them in shared text, but Haiku still slips now and then, and some senders put
 * the reference in the subject line.
 */
export function hider({ references, privateValues, prices = [] }: Secrets) {
  const anyCase = new Set<string>();
  const exactCase = new Set<string>();

  for (const reference of references) {
    const characters = reference?.replace(/[^\p{L}\p{N}]/gu, "") ?? "";
    if (characters.length < 4) continue;
    // Longer references may be printed in groups: "4839 201 176", "CC-88213".
    const pattern = [...characters].join(characters.length >= 6 ? "[\\s-]?" : "-?");
    // One with no digits, like QWERTY, could be a word or a name: match it only as printed.
    if (/\d/.test(characters)) anyCase.add(pattern);
    else if (characters.length >= 5) exactCase.add(escape(reference!.trim()));
  }

  for (const value of privateValues) {
    // "CasaAzul / sardinas2027" holds a network name and a password: hide each on its own.
    const fragments = value
      .split(/[\s/,:;]+/)
      .filter((fragment) => !/^(?:19|20)\d{2}(?:-\d{2}-\d{2}.*)?$/.test(fragment));
    for (const secret of [value.trim(), ...fragments]) {
      if (secret.length >= 4 && /\d/.test(secret)) anyCase.add(escape(secret));
    }
    if (value.trim().length >= 5) exactCase.add(escape(value.trim()));
  }

  const patterns = [
    ...prices.flatMap((price) => (price && price.minor > 0 ? pricePattern(price) : [])),
    ...wholeWords(anyCase, "giu"),
    ...wholeWords(exactCase, "gu"),
  ];
  return (text: string): string =>
    patterns.reduce((result, pattern) => result.replace(pattern, HIDDEN), text);
}

/** The fields of an item that the whole group reads as text, besides its `details`. */
export const sharedTextFields = ["kind", "title", "summary", "provider", "location"] as const;

/** An item with `hide` run over the text the group reads. */
export function hideInItem<T extends { details: Detail[] }>(
  item: T,
  hide: (text: string) => string,
) {
  const safe = {
    ...item,
    details: item.details.map(({ label, value }) => ({ label: hide(label), value: hide(value) })),
  };
  const text = safe as Record<string, unknown>;
  for (const field of sharedTextFields) {
    const value = text[field];
    if (typeof value === "string") text[field] = hide(value);
  }
  return safe;
}

/**
 * Hides anything in an email's subject that looks like a booking reference. Subjects are listed
 * before the email has been read, and for emails that never yield an item, so the real
 * reference may not be known.
 */
export function hideLikelyReferences(subject: string): string {
  return subject
    .replace(/(?<![\p{L}\p{N}])(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{4,}(?![\p{L}\p{N}])/gu, (token) =>
      // Dates such as 2027-06-11 say something useful and give nothing away.
      /^\d{1,4}-\d{1,2}(?:-\d{1,4})?$/.test(token) ? token : HIDDEN,
    )
    .replace(
      /(?<=\b(?:ref|reference|booking|confirmation|reservation|pnr|code|number|no)\b\.?\s*[:#(]?\s*)[A-Z]{5,8}(?![\p{L}\p{N}])/giu,
      // The flag ignores case for the words before it; the reference itself is in capitals.
      (token) => (token === token.toUpperCase() ? HIDDEN : token),
    );
}

/** Money next to a currency, so "Room 384" survives when the booking cost €384. */
const MONEY =
  /(?:[£€$¥₹]|\b(?:EUR|GBP|USD|CHF|SEK|NOK|DKK|PLN|CZK|HUF|MAD|TRY|AUD|CAD|NZD|JPY)\b)\s?\d|\d\s?(?:[£€$¥₹]|(?:EUR|GBP|USD|CHF|SEK|NOK|DKK|PLN|CZK|HUF|MAD|TRY|AUD|CAD|NZD|JPY)\b)/;
const PRICE_LABEL =
  /\b(?:prices?|totals?|subtotal|costs?|fares?|paid|payments?|amounts?|rates?)\b/i;

/** A detail that restates what the booking cost, such as "Total paid: £156.20 each". */
export function isPriceDetail({ label, value }: { label: string; value: string }): boolean {
  return PRICE_LABEL.test(label) && (MONEY.test(value) || /^[\d.,\s]+$/.test(value));
}

const AMOUNT = "\\d[\\d.,]*";
const UNIT =
  "(?:[£€$¥₹]|(?:EUR|GBP|USD|CHF|SEK|NOK|DKK|PLN|CZK|HUF|MAD|TRY|AUD|CAD|NZD|JPY|euros?|pounds?|dollars?)(?![\\p{L}]))";
const ANY_MONEY = new RegExp(
  `(?:(?<![\\p{L}])${UNIT}\\s?${AMOUNT}|(?<![\\p{L}\\p{N}])${AMOUNT}\\s?${UNIT})`,
  "giu",
);

/** Hides every amount of money, whoever it's owed to. For text that must hold no prices at all. */
export function hideMoney(text: string): string {
  return text.replace(ANY_MONEY, HIDDEN);
}

/** How many decimal places a currency has: 2 for GBP, 0 for JPY. */
export function currencyDecimals(currency: string): number {
  const format = new Intl.NumberFormat("en", { style: "currency", currency });
  return format.resolvedOptions().maximumFractionDigits ?? 2;
}

function pricePattern({ minor, currency }: Price): RegExp {
  const decimals = currencyDecimals(currency);
  const padded = String(minor).padStart(decimals + 1, "0");
  const whole = padded.slice(0, padded.length - decimals);
  const fraction = padded.slice(padded.length - decimals);
  const isWhole = !Number(fraction);
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, "[.,'\\s]?");
  const amount = isWhole
    ? `${grouped}(?:[.,]0{${Math.max(decimals, 1)}})?`
    : `${grouped}[.,]${fraction}`;

  const symbol = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
  })
    .formatToParts(0)
    .find((part) => part.type === "currency")!.value;
  const unit = `(?:${currency}|${escape(symbol)})`;
  // Pence make an amount distinctive enough to hide on its own; a round number needs its currency.
  const bare = isWhole ? "" : `|${amount}`;
  return new RegExp(
    `(?<![\\p{L}\\p{N}.,])(?:${unit}\\s?${amount}|${amount}\\s?${unit}${bare})(?![\\p{L}\\p{N}]|[.,]\\d)`,
    "giu",
  );
}

/** Whole words only, so a four-digit code doesn't blank out part of a phone number. */
function wholeWords(patterns: Set<string>, flags: string): RegExp[] {
  if (patterns.size === 0) return [];
  const longestFirst = [...patterns].sort((a, b) => b.length - a.length);
  return [new RegExp(`(?<![\\p{L}\\p{N}])(?:${longestFirst.join("|")})(?![\\p{L}\\p{N}])`, flags)];
}

function escape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}
