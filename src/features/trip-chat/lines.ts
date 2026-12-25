import type { ReviewItem } from "@/features/extraction/items/schema";
import { NAMES } from "@/features/item-editing/draft";
import type { EditView, ItemEdit } from "@/features/item-editing/schema";
import { isHire, isJourney } from "@/features/trip-board/kinds";
import { whereOf } from "@/features/trip-board/words";
import { changedFields } from "@/features/trip-items/changed-fields";
import { dayOf, joined, shortDay } from "@/features/trip-items/format";
import type { SharedTripItem } from "@/features/trip-items/schema";
import type { Person, WhoIsOn } from "@/features/trip-items/who";
import { whoLabel } from "@/features/trip-items/who-words";

import type { FieldChange, ItemLine } from "./schema";

// Items and edits in a few words, made from what's stored or about to be. Nothing here comes from Claude's
// reply, so what a card says is what its button does.

const DAY = 86_400_000;

/** "Thu 31 Dec, 14:30". A date that isn't close says its year, or a wrong one would go unnoticed. */
export function whenText(local: string | null): string {
  if (!local) return "";
  const days = (dayOf(local).getTime() - Date.now()) / DAY;
  const year = (days < -60 || days > 270) && ` ${local.slice(0, 4)}`;
  return [shortDay.format(dayOf(local)) + (year || ""), local.slice(11)].filter(Boolean).join(", ");
}

/** "Thu 31 Dec, 14:30 to 18:40" */
function spanText(start: string | null, end: string | null): string {
  if (!start) return end ? `Until ${whenText(end)}` : "No date yet";
  if (!end || end === start) return whenText(start);
  if (end.slice(0, 10) !== start.slice(0, 10)) return `${whenText(start)} to ${whenText(end)}`;
  return end.slice(11) ? `${whenText(start)} to ${end.slice(11)}` : whenText(start);
}

/** Who's going, and who's asking: they're "you". */
export type Asking = { travellers: Person[]; youId?: string | null };
const NOBODY: Asking = { travellers: [] };

export function itemLine(item: SharedTripItem, { travellers, youId }: Asking = NOBODY): ItemLine {
  const { id, category, title, legs, people } = item;
  // Until someone says who it's for, the names on its booking.
  const who = whoLabel(item.who.on, travellers, youId) ?? people.join(", ");
  const lines =
    legs.length > 0
      ? legs.map(({ flightNumber, departure, arrival }) =>
          joined([
            `${departure.airport ?? "?"} to ${arrival.airport ?? "?"}`,
            spanText(departure.localTime, arrival.localTime),
            flightNumber,
          ]),
        )
      : [spanText(item.startsLocal, item.endsLocal), whereOf(item) ?? ""];
  return { id, category, title, lines: [...lines, who].filter(Boolean) };
}

/** The same for an item that isn't on the trip yet. */
export function reviewLine(
  id: string,
  item: ReviewItem,
  on: WhoIsOn | null = null,
  asking: Asking = NOBODY,
): ItemLine {
  const title =
    item.category === "flight"
      ? item.provider
        ? `${item.provider} flight`
        : "Flight"
      : item.title;
  const line: SharedTripItem = {
    ...NOTHING,
    who: { ...NOTHING.who, on: on ?? [] },
    id,
    category: item.category,
    title,
    people: item.people,
    ...(item.category === "flight"
      ? {
          legs: item.segments.map((leg) => ({
            ...leg,
            departure: { ...leg.departure, at: null },
            arrival: { ...leg.arrival, at: null },
          })),
        }
      : {
          kind: item.kind,
          location: item.location || null,
          endLocation: item.endLocation || null,
          startsLocal: item.startsLocal,
          endsLocal: item.endsLocal,
        }),
  };
  return itemLine(line, asking);
}

const NOTHING: Omit<SharedTripItem, "id" | "category" | "title"> = {
  kind: "",
  summary: null,
  provider: null,
  location: null,
  endLocation: null,
  startsLocal: null,
  endsLocal: null,
  timeZone: null,
  endTimeZone: null,
  startsAt: null,
  people: [],
  who: { on: [], isChosen: false, names: [], version: 0 },
  addedBy: null,
  details: [],
  legs: [],
  version: 0,
  needsCheck: false,
  duplicateNote: null,
  duplicate: null,
  issues: [],
  mustFix: false,
};

/**
 * Everything an edit would change, field by field. It has to be everything: the tap on the card is all that
 * stands between a hidden instruction in someone's email and the trip.
 */
export function editChanges(
  view: EditView,
  edit: ItemEdit,
  { travellers, youId }: Asking = NOBODY,
): FieldChange[] {
  const [before, after]: Record<string, unknown>[] = [view.item, edit.item];
  const changes = changedFields(view.item, edit.item).flatMap((field): FieldChange[] => {
    if (field === "segments") return legChanges(view.item, edit.item);
    const isPrivate = field === "reference" || field === "price" || field === "privateDetails";
    return [
      {
        name: nameOf(field, edit.item),
        // The browser never learns what the old one was.
        from: isPrivate && hasStored(view, field) ? "saved, and hidden" : valueText(before[field]),
        to: valueText(after[field]),
      },
    ];
  });
  for (const field of ["reference", "price"] as const) {
    // Cleared, with nothing in its place: the item itself looks the same.
    if (view.kept[field] && !edit.kept[field] && !edit.item[field]) {
      changes.push({ name: NAMES[field], from: "saved, and hidden", to: "" });
    }
  }
  if (edit.who) {
    const [from, to] = [view.who.on, edit.who.on].map(
      (on) => whoLabel(on, travellers, youId) ?? "",
    );
    changes.push({ name: NAMES.who, from, to });
  }
  return changes;
}

const hasStored = ({ kept }: EditView, field: string) =>
  (field === "reference" && kept.reference) || (field === "price" && kept.price);

function nameOf(field: string, item: ReviewItem): string {
  if (item.category !== "flight") {
    if (field === "location" && isJourney(item)) return "leaves from";
    if (field === "startsLocal" && isHire(item)) return "pick-up";
    if (field === "endsLocal" && isHire(item)) return "return";
  }
  return NAMES[field] ?? field;
}

function valueText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") {
    return /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(value) ? whenText(value) : value;
  }
  if (!Array.isArray(value)) return JSON.stringify(value);
  return value
    .map((entry) =>
      typeof entry === "string"
        ? entry
        : [entry.label, entry.value].filter((text) => text !== "").join(": "),
    )
    .join(" · ");
}

type Leg = Extract<ReviewItem, { category: "flight" }>["segments"][number];

function legChanges(before: ReviewItem, after: ReviewItem): FieldChange[] {
  if (before.category !== "flight" || after.category !== "flight") return [];
  const count = Math.max(before.segments.length, after.segments.length);
  return Array.from({ length: count }, (_, index) => {
    const [from, to] = [before.segments[index], after.segments[index]].map(legText);
    return { name: count > 1 ? `flight ${index + 1}` : "flight", from, to };
  }).filter(({ from, to }) => from !== to);
}

function legText(leg: Leg | undefined): string {
  if (!leg) return "";
  const end = ({ airport, localTime, timeZone }: Leg["departure"]) =>
    [airport ?? "?", whenText(localTime), timeZone && `(${timeZone})`].filter(Boolean).join(" ");
  return joined([leg.airline, leg.flightNumber, `${end(leg.departure)} to ${end(leg.arrival)}`]);
}
