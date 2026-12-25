import type { RawExtraction } from "../../src/features/extraction/items/schema.ts";

// What the fake Claude finds in an email, some images or pasted text. It understands nothing: it reads
// a simple line format and a few triggers, so the same input always gives the same items. Both are
// described in the README, "Running without Claude".

type Flight = RawExtraction["flights"][number];
type Leg = Flight["segments"][number];
type Item = RawExtraction["items"][number];

export type FakeImage = { width: number; height: number } | null;
/** `today` is "2027-06-11". Dates written as "+3" count from it. */
export type FakeSource = { text: string; subject?: string; images?: FakeImage[]; today: string };

export type FakeReading =
  | { result: "answer"; answer: RawExtraction }
  | { result: "error"; status: number }
  | { result: "refusal" };

const CASES = ["several", "check", "nothing", "missing", "error", "refusal"] as const;
type Case = (typeof CASES)[number];

const TRIGGER = new RegExp(`\\[fake:(${CASES.join("|")})(?:-(\\d{3}))?\\]`, "i");

/** Images hold no text to read, so their width in pixels picks the case. */
const CASE_BY_WIDTH = new Map<number, Case>(CASES.map((name, index) => [641 + index, name]));

const SEVERAL = `
stay: Hotel Falso | start=+1 15:00 | end=+4 11:00 | zone=Europe/Madrid | where=Calle Inventada 12, Málaga | ref=FAKE-1001 | price=384.00 EUR | code=7714 | Breakfast=Included
food: Dinner at Casa Falsa | start=+1 20:30 | zone=Europe/Madrid | where=Plaza Inventada 3, Málaga
flight: FK101 | with=Fake Air | from=LGW | to=AGP | start=+1 09:10 | end=+1 12:55 | zone=Europe/London | endzone=Europe/Madrid | ref=FAKE02
`;
const TO_CHECK =
  "activity: Kayak tour | start=+2 18:00 | end=+2 16:00 | zone=Europe/Madrid | where=Playa Inventada, Málaga";

const LINE = /^[\s>*-]*(flight|stay|transport|food|activity|other):\s*(\S.*)$/gim;

export function readSource(source: FakeSource): FakeReading {
  const { text, today } = source;
  const trigger = TRIGGER.exec(`${source.subject ?? ""}\n${text}`);
  const name = trigger
    ? CASES.find((known) => known === trigger[1].toLowerCase())
    : source.images?.map((image) => image && CASE_BY_WIDTH.get(image.width)).find(Boolean);
  const answer = (answer: RawExtraction): FakeReading => ({ result: "answer", answer });

  switch (name) {
    case "error":
      return { result: "error", status: Number(trigger?.[2] ?? 500) };
    case "refusal":
      return { result: "refusal" };
    case "nothing":
      return answer(readLines("", today));
    case "several":
      return answer(readLines(SEVERAL, today));
    case "check":
      return answer({
        ...readLines(TO_CHECK, today),
        uncertain: ["The end time: it's before the start"],
      });
    case "missing": {
      const read = readLines(SEVERAL, today);
      return answer({ ...read, items: read.items.filter((item) => item.category !== "stay") });
    }
  }

  const lines = readLines(text, today);
  return answer(lines.parts.length > 0 ? lines : guess(source));
}

/** Reads every "category: title | key=value" line. */
export function readLines(text: string, today: string): RawExtraction {
  const parts: RawExtraction["parts"] = [];
  const flights: Flight[] = [];
  const items: Item[] = [];

  for (const [, word, rest] of text.matchAll(LINE)) {
    const category = word.toLowerCase() as RawExtraction["parts"][number]["category"];
    const [title, ...fields] = rest.split("|").map((part) => part.trim());
    const values = new Map<string, string>();
    const details: Item["details"] = [];
    for (const field of fields) {
      const at = field.indexOf("=");
      const label = field.slice(0, Math.max(at, 0)).trim();
      const value = field.slice(at + 1).trim();
      if (KEYS.has(label)) values.set(label, value);
      else if (value) details.push({ label: label || "Note", value });
    }
    const get = (key: string) => values.get(key) || null;
    const time = (key: string) => resolveTime(get(key), today);
    const shared = {
      provider: get("with") ?? "",
      reference: get("ref"),
      people: get("people")?.split(",") ?? [],
      details,
      price: get("price") ?? "",
    };

    if (category === "flight") {
      const leg: Leg = {
        airline: shared.provider,
        flightNumber: title,
        departure: { airport: get("from"), localTime: time("start"), timeZone: get("zone") },
        arrival: {
          airport: get("to"),
          localTime: time("end"),
          timeZone: get("endzone") ?? get("zone"),
        },
      };
      // Lines with the same reference are legs of one booking.
      const booking =
        shared.reference && flights.find(({ reference }) => reference === shared.reference);
      if (booking) {
        booking.segments.push(leg);
        continue;
      }
      flights.push({ ...shared, segments: [leg] });
    } else {
      const code = get("code");
      items.push({
        ...shared,
        category,
        kind: get("kind") ?? category,
        title,
        startsLocal: time("start"),
        endsLocal: time("end"),
        timeZone: get("zone"),
        endTimeZone: get("endzone"),
        location: get("where") ?? "",
        endLocation: get("to") ?? "",
        privateDetails: code ? [{ label: "Code", value: code }] : [],
        summary: get("summary") ?? "",
      });
    }
    parts.push({ category, name: title });
  }
  return { parts, flights, items, uncertain: [] };
}

/** Everything else on a line becomes a detail. */
const KEYS = new Set(
  "start end zone endzone where ref people with price kind summary code from to".split(" "),
);

/** One item from input that isn't in the line format, with the date marked as a guess. */
function guess({ text, subject, images = [], today }: FakeSource): RawExtraction {
  const [size] = images;
  const image = size ? `Plan from a ${size.width} × ${size.height} image` : "Plan from an image";
  const firstLine = text.split("\n").find((line) => line.trim());
  const title = subject?.replace(/^((fwd?|re):\s*)+/i, "") || firstLine;
  if (!title && images.length === 0) return readLines("", today);

  const all = `${subject ?? ""}\n${text}`;
  const day = /\b\d{4}-\d{2}-\d{2}\b/.exec(all)?.[0] ?? "+1";
  const clock = /\b([01]\d|2[0-3]):[0-5]\d\b/.exec(all)?.[0] ?? "19:00";
  const category =
    /\b(hotel|villa|apartment|hostel|check-in)\b/i.exec(all) !== null
      ? "stay"
      : /\b(train|ferry|taxi|coach|bus|car)\b/i.exec(all) !== null
        ? "transport"
        : /\b(breakfast|lunch|dinner|table|restaurant)\b/i.exec(all) !== null
          ? "food"
          : "activity";
  const name = (title ?? image).replaceAll("|", " ").trim().slice(0, 60);
  return {
    ...readLines(`${category}: ${name} | start=${day} ${clock}`, today),
    uncertain: ["All of it: the fake Claude guesses when it isn't given its line format"],
  };
}

/** "+3 15:00" → "2027-06-14T15:00". Anything it doesn't know stays as it is, to fail the app's checks. */
export function resolveTime(value: string | null, today: string): string | null {
  const match = /^([+-]\d{1,3}|\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?$/.exec(value ?? "");
  if (!match) return value;
  const [, day, clock] = match;
  const date = /^[+-]/.test(day) ? addDays(today, Number(day)) : day;
  return clock ? `${date}T${clock}` : date;
}

function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}
