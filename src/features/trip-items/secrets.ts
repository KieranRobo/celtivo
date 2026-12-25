import { findBookingNumbers } from "./booking-numbers";
import type { Detail, Price } from "./schema";

/** What must never appear in text the whole group reads. */
export type Secrets = {
  references: (string | null)[];
  privateValues: string[];
  prices?: (Price | null)[];
};

const HIDDEN = "[hidden]";

/**
 * Returns a function that hides the given values wherever they turn up in a text, and any other ticket
 * or booking number that the words around it give away. The prompt forbids putting them in shared
 * text, but Haiku still slips now and then, and some senders put the reference in the subject line.
 * For a whole item, use `hideInItem`.
 */
export function hider(secrets: Secrets) {
  const hideValues = valueHider(secrets);
  return (text: string): string => hideValues(hideBookingNumbers(text));
}

/** Hides only the given values, for text that's changed for good: it leaves other ticket numbers alone. */
export function valueHider({ references, privateValues, prices = [] }: Secrets) {
  const anyCase = new Set<string>();
  const exactCase = new Set<string>();

  for (const reference of references) {
    const characters = reference?.replace(/[^\p{L}\p{N}]/gu, "") ?? "";
    if (characters.length < 4) continue;
    // Longer references may be printed in groups: "4839 201 176", "CC-88213".
    const pattern = [...characters].join(characters.length >= 6 ? "[\\s-]?" : "-?");
    // A booking for three has three tickets, often numbered in a row: hide 01 to 99 of the same series.
    if (/^\p{L}.{4,}\d{2}$/u.test(characters))
      anyCase.add(pattern.replace(/\d(\D*)\d$/, "\\d$1\\d"));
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

/** An issue as the group may read it. It can quote the value that failed, which may be private. */
export const issueForGroup = (issue: string, hide: (text: string) => string) =>
  hide(issue.replace(/can't use "[^]*"$/, "we couldn't use what the booking says"));

/** The fields of an item that the whole group reads as text, besides its `details`. */
export const sharedTextFields = [
  "kind",
  "title",
  "summary",
  "provider",
  "location",
  "endLocation",
] as const;

/** What an item says to the whole group. A flight that's still being read has only some of it. */
export type GroupText = {
  kind?: string;
  title?: string;
  summary?: string | null;
  provider: string | null;
  location?: string | null;
  endLocation?: string | null;
  details: Detail[];
};

/**
 * An item as the group may see it: `hide`, from `hider`, applied to all its text. A detail with nothing
 * left to say, such as "Voucher: [hidden]", is dropped.
 */
export function hideInItem<T extends GroupText>(item: T, hide: (text: string) => string): T {
  const safe = { ...item };
  for (const field of sharedTextFields) {
    const text = item[field];
    if (text) Object.assign(safe, { [field]: hide(text) });
  }
  safe.details = item.details.flatMap((detail) => {
    // The label can be what says the value is a ticket number.
    const value = hide(replaceNumbers(detail.value, numbersInValue(detail)));
    return saysNothing(value) ? [] : { label: hide(detail.label), value };
  });
  return safe;
}

/**
 * The ticket, voucher and other booking numbers in an item's shared text. Hide them in the trip's other
 * items too, and keep them in `privateDetails`: whoever booked may need them.
 */
export function bookingNumbersIn(item: GroupText): Detail[] {
  const texts = sharedTextFields.map((field) => item[field]);
  const found = [
    ...texts.flatMap((text) => (text ? findBookingNumbers(text) : [])),
    ...item.details.flatMap((detail) => [
      ...findBookingNumbers(detail.label),
      ...numbersInValue(detail).map((number) => ({ ...number, label: detail.label })),
    ]),
  ];
  return [...new Map(found.map(({ label, value }) => [value, { label, value }])).values()];
}

function numbersInValue({ label, value }: Detail) {
  const start = label.length + 2;
  return findBookingNumbers(`${label}: ${value}`)
    .filter((number) => number.start >= start)
    .map((number) => ({ ...number, start: number.start - start, end: number.end - start }));
}

const hideBookingNumbers = (text: string) => replaceNumbers(text, findBookingNumbers(text));

function replaceNumbers(text: string, numbers: { start: number; end: number }[]): string {
  if (numbers.length === 0) return text;
  const hidden = numbers.reduceRight(
    (result, { start, end }) => result.slice(0, start) + HIDDEN + result.slice(end),
    text,
  );
  // "[hidden], [hidden] and [hidden]" says no more than one does.
  return hidden.replace(
    /\[hidden\](?:[\s,;/&+]*(?:(?:and|y|i|et|und|e)\s+)?\[hidden\])+/gi,
    HIDDEN,
  );
}

const saysNothing = (value: string) =>
  value.includes(HIDDEN) &&
  !/[\p{L}\p{N}]/u.test(value.replaceAll(HIDDEN, "").replace(/\b(?:and|y|i|et|und|e)\b/gi, ""));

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
