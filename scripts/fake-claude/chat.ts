import type { Answer, Change, Field } from "../../src/features/trip-chat/answer.ts";
import { readLines, resolveTime } from "./read.ts";

// What the fake Claude makes of a chat message. Like read.ts it understands nothing: it knows a few line formats,
// one sentence about skiing, and some triggers. They're in the README, "Running without Claude".

type Reading = { result: "answer"; answer: Answer } | { result: "error" } | { result: "refusal" };
/** An item as the app's prompt gives it (`itemText` in features/trip-chat/prompt.ts). */
type Item = { id: string; title?: string; provider?: string; startsLocal?: string };

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
/** "We will be ski/snowboarding from 31st Dec - 4th Jan" */
const SKIING = /\bski.* from (\d{1,2})\w* (\w{3})\w* (?:-|to) (\d{1,2})\w* (\w{3})/i;

/** `isRetry` is when the app has turned down the first answer. */
export function answerChat(prompt: string, isRetry: boolean): Reading {
  const message = /<message from=.*>\n([\s\S]*?)\n<\/message>/.exec(prompt)?.[1] ?? "";
  const today = /^Now: \w+ (\d{4}-\d{2}-\d{2})/m.exec(prompt)?.[1] ?? "2027-01-01";
  const items = [...prompt.matchAll(/^\{"id":"i\d+".*\}$/gm)].map(([line]) => JSON.parse(line));
  if (/\[fake:error\]/i.test(message)) return { result: "error" };
  if (/\[fake:refusal\]/i.test(message)) return { result: "refusal" };

  const changes = [...addsIn(message, today), ...editsIn(message, items, today)];
  // A time the app can't use: put right when it says so, or never.
  if (/\[fake:wrong\]/i.test(message) || (/\[fake:retry\]/i.test(message) && !isRetry)) {
    for (const { fields } of changes) fields.push(field("startsLocal", "this evening"));
  }
  if (changes.length > 0) return { result: "answer", answer: { changes, reply: "", uses: [] } };

  const known = items.filter((item) => message.toLowerCase().includes(nameOf(item).toLowerCase()));
  const uses = known.length > 0 ? known : items.slice(0, 1);
  const reply =
    uses.length > 0
      ? `The fake Claude has read ${items.length} plans. See ${uses.map(nameOf).join(" and ")}.`
      : "I can't see that on the trip.";
  return { result: "answer", answer: { changes, reply, uses: uses.map(({ id }) => id) } };
}

const nameOf = ({ title, provider }: Item) => title ?? `${provider ?? ""} flight`.trim();
const field = (name: Field["name"], value: string, label = "", leg = 0): Field => ({
  name,
  leg,
  label,
  value,
});

/** Lines like those in an email or an upload each add an item. */
function addsIn(message: string, today: string): Change[] {
  const { flights, items } = readLines(message, today);
  const add = (fields: Field[]): Change => ({
    action: "add",
    item: "",
    fields: fields.filter(({ value }) => value),
  });
  const ski = SKIING.exec(message);
  const [from, to] = ski ? [dateOf(ski[1], ski[2], today), dateOf(ski[3], ski[4], today)] : [];
  return [
    ...(from && to
      ? [
          add([
            field("category", "activity"),
            field("kind", "skiing"),
            field("title", "Skiing and snowboarding"),
            field("startsLocal", from),
            field("endsLocal", to),
          ]),
        ]
      : []),
    ...flights.map((flight) =>
      add([
        field("category", "flight"),
        field("provider", flight.provider),
        field("reference", flight.reference ?? ""),
        ...flight.people.map((name) => field("people", name)),
        ...flight.segments.flatMap((leg, index) => [
          field("airline", leg.airline, "", index + 1),
          field("flightNumber", leg.flightNumber ?? "", "", index + 1),
          field("departureAirport", leg.departure.airport ?? "", "", index + 1),
          field("departureTime", leg.departure.localTime ?? "", "", index + 1),
          field("departureTimeZone", leg.departure.timeZone ?? "", "", index + 1),
          field("arrivalAirport", leg.arrival.airport ?? "", "", index + 1),
          field("arrivalTime", leg.arrival.localTime ?? "", "", index + 1),
          field("arrivalTimeZone", leg.arrival.timeZone ?? "", "", index + 1),
        ]),
      ]),
    ),
    ...items.map((item) =>
      add([
        field("category", item.category),
        field("kind", item.kind),
        field("title", item.title),
        field("startsLocal", item.startsLocal ?? ""),
        field("endsLocal", item.endsLocal ?? ""),
        field("timeZone", item.timeZone ?? ""),
        field("location", item.location),
        field("endLocation", item.endLocation),
        field("reference", item.reference ?? ""),
        field("price", item.price),
        ...item.people.map((name) => field("people", name)),
        ...item.details.map(({ label, value }) => field("detail", value, label)),
        ...item.privateDetails.map(({ label, value }) => field("privateDetail", value, label)),
      ]),
    ),
  ];
}

const EDIT_KEYS: Record<string, Field["name"]> = {
  title: "title",
  start: "startsLocal",
  end: "endsLocal",
  where: "location",
  ref: "reference",
  code: "privateDetail",
  people: "people",
};

/** "edit: Dinner | start=+2 21:00" and "remove: Dinner", by the item's title. */
function editsIn(message: string, items: Item[], today: string): Change[] {
  return [...message.matchAll(/^(edit|remove): *([^|\n]+)(.*)$/gim)].flatMap(
    ([, action, title, rest]): Change[] => {
      const wanted = title.trim().toLowerCase();
      const found =
        wanted === "everything"
          ? items
          : items.filter((item) => nameOf(item).toLowerCase() === wanted).slice(0, 1);
      const fields = rest.split("|").flatMap((part) => {
        const [key, value = ""] = part.split("=").map((text) => text.trim());
        if (!key) return [];
        const isTime = key === "start" || key === "end";
        const name = EDIT_KEYS[key];
        return field(
          name ?? "detail",
          isTime ? (resolveTime(value, today) ?? "") : value,
          name === "privateDetail" ? "Door code" : name ? "" : key,
        );
      });
      return found.map(({ id }) => ({
        action: action.toLowerCase() as "edit" | "remove",
        item: id,
        fields: action.toLowerCase() === "edit" ? [...fields] : [],
      }));
    },
  );
}

/** The next 31 December from today. */
function dateOf(day: string, month: string, today: string): string {
  const number = MONTHS.indexOf(month.toLowerCase()) + 1;
  const rest = `${String(number).padStart(2, "0")}-${day.padStart(2, "0")}`;
  const year = Number(today.slice(0, 4));
  return rest >= today.slice(5) ? `${year}-${rest}` : `${year + 1}-${rest}`;
}
