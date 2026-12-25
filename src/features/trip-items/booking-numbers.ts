// Finds ticket, voucher, order and booking numbers in text by the words around them: "Ticket numbers
// are B00000001 and B00000002". Going by the words, not only the look of a code, is what lets flight
// numbers, seats, postcodes and phone numbers through. The rules and their gaps are in
// docs/product/trip-page.md, "Ticket numbers in shared text". Used through ./secrets.

export type BookingNumber = {
  start: number;
  end: number;
  value: string;
  /** The words that gave it away, e.g. "Ticket numbers". */
  label: string;
};

// Matched against text with its accents taken off, so "réservation" is "reservation" here. English, then
// Spanish, Catalan, Portuguese, French and German.
const BOOKING = [
  "e-?tickets?|tickets?|vouchers?|coupons?|bookings?|orders?|confirmations?|reservations?|receipts?|invoices?|transactions?|purchases?|pass(?:es)?|itinerar(?:y|ies)",
  "billetes?|boletos?|entradas?|bonos?|reservas?|pedidos?|compras?|confirmacion(?:es)?|facturas?",
  "bitllets?|entrades|comand(?:a|es)|confirmacio",
  "bilhetes?|encomendas?|confirmacao|faturas?|compra",
  "billets?|commandes?|dossiers?|bons?|factures?",
  "buchung(?:en)?|reservierung(?:en)?|bestellung(?:en)?|bestell|auftrag|fahrkarten?|fahrscheine?|gutscheine?|bestatigung|vorgang|rechnung",
].join("|");
/** Too vague to count on their own, but not in "customer number". */
const ACCOUNT =
  "customer|client|member(?:ship)?|loyalty|account|contract|agreement|policy|card|collection|pick-?up|check-?in|redemption";
const NUMBER =
  "numbers?|nos?\\b\\.?|nums?\\b\\.?|n\\.?°\\.?|nrs?\\b\\.?|#|codes?|ids?\\b|numeros?|nummern?|codigos?|codis?|codi|cod\\.";
const REFERENCE =
  "pnrs?|refs?\\b\\.?|references?|(?:record )?locators?|localizador(?:es)?|localitzadors?|referencias?|referencies|referenz(?:en)?";
const OF = "(?:(?:de|del|do|da|der|des|la|el|le|votre|your|su|tu)\\s+|d['’]|l['’])*";

/** Words that say outright that a number follows. */
const EXPLICIT = `(?:${BOOKING}|${ACCOUNT})s?[\\s-]?(?:${NUMBER}|${REFERENCE})|(?:${NUMBER})\\s*${OF}(?:${BOOKING})|${REFERENCE}`;
const LABEL = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:(?<explicit>${EXPLICIT})|(?<plain>${BOOKING}))(?:(?<=[#.°])|(?![\\p{L}\\p{N}]))`,
  "giu",
);

const CURRENCY =
  "(?:[£€$¥₹]|(?:EUR|GBP|USD|CHF|SEK|NOK|DKK|PLN|CZK|HUF|MAD|TRY|AUD|CAD|NZD|JPY)\\b)";
/** What looks like a code, or part of one, and isn't. */
const HARMLESS = [
  "\\[hidden\\]",
  "[\\w.+-]+@[\\w.-]+",
  // A phone number in international form.
  "\\+\\d[\\d\\s().-]*\\d",
  // Times: 10:30, 10h30, 7.15pm.
  "\\d{1,2}(?::\\d{2}|[hH]\\d{2}|\\.\\d{2}(?=\\s?[ap]\\.?m))(?::\\d{2})?(?![\\p{L}\\p{N}])",
  // Dates, and seasons such as 2027-28.
  "\\d{4}-\\d{2}-\\d{2}(?:T[\\d:]+)?(?![\\p{L}\\p{N}])",
  "[0-3]?\\d(?<separator>[./-])[0-3]?\\d\\k<separator>(?:20)?\\d{2}(?![\\p{L}\\p{N}])",
  "(?:19|20)\\d{2}[/–-](?:20)?\\d{2}(?![\\p{L}\\p{N}-])",
  // Money and quantities.
  `${CURRENCY}\\s?\\d[\\d.,]*`,
  `\\d[\\d.,]*\\s?${CURRENCY}`,
  "\\d+(?:[.,]\\d+)?(?:x|kg|km|cm|mm|m|l|cc|gb|h|hrs?|mins?|st|nd|rd|th|%)(?![\\p{L}\\p{N}])",
  "\\d+ (?:x|kg|km|mins?|minutes|hrs?|hours?|days?|nights?|adults?|child(?:ren)?|people|persons?|passengers?|guests?|bags?|tickets?)(?![\\p{L}\\p{N}])",
].join("|");
/** Not in the middle of a word, or of a date or time. */
const GROUP_END = "(?![\\p{L}\\p{N}]|[-/.:]\\d)";
const CODE = [
  // In groups: "4839 201 176", "125 2400000001", "12 34 56 78", "AB12 CD34".
  `\\d{2,}(?: \\d{3,})+${GROUP_END}`,
  `\\d{2}(?: \\d{2}){2,}${GROUP_END}`,
  `(?=[A-Z]*\\d)[A-Z0-9]{3,5}(?: (?=[A-Z]*\\d)[A-Z0-9]{3,5})+${GROUP_END}`,
  // In one piece, dashes and slashes included.
  "(?=[\\p{L}\\-–/._]*\\d)[\\p{L}\\p{N}]+(?:[\\-–/._]+[\\p{L}\\p{N}]+)*",
  // Letters only, like QWERTY.
  `[A-Z]{5,8}${GROUP_END}(?! [A-Z]{2})`,
].join("|");
const TOKEN = new RegExp(`(?<![\\p{L}\\p{N}])(?:(?<harmless>${HARMLESS})|(?<code>${CODE}))`, "gu");

const PHONE_WORDS =
  "phone|telephone|telefono|telefon|telefone|tel|call|ring|mobile|movil|whatsapp|fax|contact|helpline|hotline|llamar|appeler";
/** A short code or a plain number straight after one of these is what the word says it is. */
const FACT_WORDS = [
  PHONE_WORDS,
  "flights?|vuelos?|vols?|flug|voos?|trains?|tren(?:es)?|zug|comboio|bus(?:es)?|autobus|autocar|coach(?:es)?|ferry|lines?|linea|linha|ligne|linie|routes?|services?",
  "platforms?|anden|quai|gleis|stops?|parada|arret|gates?|puerta|porte|terminals?|seats?|asientos?|seients?|sieges?|sitz(?:e|platz)?|carriages?|cars?|coches?|voitures?|wagen",
  "rooms?|habitacion|chambres?|zimmer|floors?|tables?|apartments?|flats?|doors?|desks?|offices?|bays?|zones?|plates?|registration|matricula",
  "postcodes?|postal code|zip(?: code)?|cp|address|streets?|calle|carrer|rue|rua|avenue|avenida|road|at|by|from|until|to",
].join("|");
const IS = "is|are|es|son|est|sont|ist|sind|sao|e";
const AFTER_FACT = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${FACT_WORDS})(?:\\s+(?:${NUMBER}))?[\\s:#.(-]*(?:(?:${IS})\\s+)?$`,
  "iu",
);
const PHONE_BEFORE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${PHONE_WORDS})(?![\\p{L}\\p{N}])`, "iu");
/** Nothing but punctuation and joining words: the next number belongs with the last. */
const JOINED = new RegExp(
  `^(?:[\\s,;:&+=#|/()"'“”.–-]|(?<![\\p{L}])(?:and|or|y|i|et|und|oder|ou|o|${IS}|${NUMBER})(?![\\p{L}]))*$`,
  "iu",
);
const POINTS_AT = new RegExp(`(?:[:#=(]|(?<![\\p{L}])(?:${IS}))\\s*$`, "iu");
const SENTENCE_END = /[.!?]\s/;
/** How far past a label, or past the last number, to look for another. */
const REACH = 60;

const FLIGHT_NUMBER = /^(?:[A-Z]{2,3}|U2|W[469])\d{1,4}$/;
const POSTCODE = /^(?:\d{4}-\d{3}|\d{5}-\d{3,4}|[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2})$/;
const PLURAL_BOOKINGS = /^(?:bookings|reservations|reservas|reservierungen|buchungen)$/i;

/** Every booking number in the text, in order. */
export function findBookingNumbers(original: string): BookingNumber[] {
  const text = withoutAccents(original);
  const tokens = [...text.matchAll(TOKEN)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    value: match[0],
    isCode: match.groups!.code !== undefined,
  }));
  if (tokens.length === 0) return [];

  const found = new Map<number, BookingNumber>();
  for (const label of text.matchAll(LABEL)) {
    const isExplicit = label.groups!.explicit !== undefined;
    const labelEnd = label.index + label[0].length;
    const add = ({ start, end }: { start: number; end: number }) =>
      found.set(start, {
        start,
        end,
        value: original.slice(start, end),
        label: original.slice(label.index, labelEnd),
      });

    // "B00000001 is your ticket number" and "PR000001 (voucher)".
    const before = tokens.findLast(({ end }) => end <= label.index);
    if (before?.isCode && isCodeLike(before.value, isExplicit)) {
      const between = text.slice(before.end, label.index);
      const isBracketed = /^\s*\($/.test(between) && text[labelEnd] === ")";
      const isNamed = new RegExp(`^\\s+(?:${IS}|as)\\s+(?:\\p{L}+\\s+)?$`, "iu").test(between);
      if (isBracketed || isNamed) add(before);
    }

    // A phone line for bookings: "Phone for reservations: 600 000 000".
    let isPhoneLine =
      !isExplicit &&
      (PLURAL_BOOKINGS.test(label[0]) ||
        PHONE_BEFORE.test(/[^.,;\n]{0,30}$/.exec(text.slice(0, label.index))![0]));

    let from = labelEnd;
    /** The last number hidden, the only sort of thing a short one can be compared with. */
    let last: string | null = null;
    let isFirst = true;
    let isFact = false;
    let isAfterHidden = false;
    for (const token of tokens) {
      if (token.start < from) continue;
      const gap = text.slice(from, token.start);
      if (gap.length > REACH || SENTENCE_END.test(gap)) break;
      const isJoined = JOINED.test(gap);
      if (!isJoined && gap.includes("\n")) break;

      if (PHONE_BEFORE.test(gap)) isPhoneLine = true;
      const { value } = token;
      if (!token.isCode) {
        isAfterHidden = value === "[hidden]";
        // Another phone number may follow.
        isFact = value.startsWith("+");
        isFirst = false;
        from = token.end;
        continue;
      }
      if (!/\d/.test(value)) {
        // Otherwise it's a word in capitals, and stays part of the gap.
        if (!isExplicit || !isJoined || isFact) continue;
        add(token);
        last = value;
        isFirst = false;
        from = token.end;
        continue;
      }

      isFact = AFTER_FACT.test(gap) || (isFact && isJoined);
      const isLong = isLongCode(value);
      const isNumber = /^[\d\s./–-]+$/.test(value);
      let isHidden: boolean;
      if (isFact || (isPhoneLine && isNumber)) {
        // No seat, gate or bus is this long.
        isHidden = isLong && length(value) >= 8;
      } else if (last !== null) {
        isHidden = isLong || (isAlike(value, last) && (isJoined || length(value) >= 6));
      } else if (isJoined && isFirst) {
        isHidden = isCodeLike(value, isExplicit, POINTS_AT.test(gap));
      } else {
        const least = isExplicit || isAfterHidden ? 6 : POINTS_AT.test(gap) ? 7 : Infinity;
        isHidden = isLong || (isNumber && !POSTCODE.test(value) && length(value) >= least);
      }
      if (isHidden) {
        add(token);
        last = value;
        isFact = false;
      }
      isFirst = false;
      from = token.end;
    }
  }
  return [...found.values()].sort((a, b) => a.start - b.start);
}

const length = (code: string) => code.replace(/[^\p{L}\p{N}]/gu, "").length;
const isMixed = (code: string) => /\p{L}/u.test(code) && /\d/.test(code);

/** Right after a label: "ticket no. 1234" is clear, but "ticket 1234" could be anything. */
function isCodeLike(code: string, isExplicit: boolean, isPointedAt = false): boolean {
  if (isExplicit) return length(code) >= 3;
  if (POSTCODE.test(code) || (!isPointedAt && FLIGHT_NUMBER.test(code))) return false;
  if (isMixed(code)) return length(code) >= 5 && !isName(code);
  // "Reservation: 020 7946 0000" is who to ring.
  if (/^0[\d ]+ [\d ]+$/.test(code) && length(code) >= 9) return false;
  return length(code) >= 5;
}

/** Letters and digits, too long for a seat or a flight: a code even some words after a label. */
function isLongCode(code: string): boolean {
  return (
    isMixed(code) &&
    length(code) >= 6 &&
    !isName(code) &&
    !FLIGHT_NUMBER.test(code) &&
    !POSTCODE.test(code)
  );
}

/** "Studio54": codes in small letters are rare, and have more digits. */
const isName = (code: string) => /\p{Ll}/u.test(code) && code.replace(/\D/g, "").length < 4;

/** Printed like the number before it in a list. Plain numbers must be as long: "12345, 08001 Barcelona". */
function isAlike(a: string, b: string): boolean {
  if (isMixed(a) !== isMixed(b)) return false;
  return Math.abs(length(a) - length(b)) <= (isMixed(a) ? 1 : 0);
}

/** "Nº réservation" → "N° reservation", keeping every character in its place. */
const withoutAccents = (text: string) =>
  text.replace(/[À-ž]/g, (letter) => letter.normalize("NFD")[0]).replaceAll("º", "°");
