import {
  generalItemCategories,
  tripItemCategories,
  type TripItemCategory,
} from "@/features/trip-items/schema";
import { reviewItemSchema, type ReviewItem } from "@/features/extraction/items/schema";
import type { EditView, ItemEdit } from "@/features/item-editing/schema";
import { changedFields } from "@/features/trip-items/changed-fields";
import { maybeSamePerson } from "@/features/trip-items/people";
import { sameWho } from "@/features/trip-items/who";
import { checkReviewItems } from "@/features/uploads/review";

import {
  generalFields,
  legFields,
  type Answer,
  type Change,
  type Field,
  type FieldName,
} from "./answer";
import { MAX_CHANGES } from "./schema";
import { whoSaid, type Going } from "./who";

// Turns the named fields in Claude's answer into the items and edits that uploads and the Edit form make, and
// puts them through the same checks. What can't be used is a problem, in words Claude can act on.

/** `P` is how the caller knows an item: its database id. */
export type Resolved = {
  adds: ReviewItem[];
  edits: { id: string; view: EditView; edit: ItemEdit }[];
  removals: string[];
  /** Items the answer would "change" to what they say already. */
  unchanged: string[];
  uses: string[];
  problems: string[];
  /** There were more changes than one message may make. */
  isCutShort: boolean;
};

export type ResolveContext = {
  /** Item ids by the short ids Claude was given: "i1". */
  ids: Map<string, string>;
  /** The trip's time zone, for new items that don't name one. Null when nothing on the trip says. */
  timeZone: string | null;
  /** Who wrote the message, and what it says. */
  writer?: { name: string; message: string } | null;
  /** Who's going, for telling who an edit puts on a plan. */
  going?: Going;
  /** An item as its edit form opens, or null once it's gone. */
  viewOf: (id: string) => Promise<EditView | null>;
};

export async function resolveAnswer(answer: Answer, context: ResolveContext): Promise<Resolved> {
  const result: Resolved = {
    adds: [],
    edits: [],
    removals: [],
    unchanged: [],
    uses: [],
    problems: [],
    isCutShort: false,
  };
  const idOf = (short: string) => context.ids.get(short.trim().toLowerCase());
  result.uses = [...new Set(answer.uses.flatMap((short) => idOf(short) ?? []))];

  const changes = mergeEdits(
    answer.changes.map((change) => ({ ...change, item: change.item.trim().toLowerCase() })),
  );
  result.isCutShort = changes.length > MAX_CHANGES;
  for (const [index, change] of changes.slice(0, MAX_CHANGES).entries()) {
    const name = change.action === "add" ? `change ${index + 1} (add)` : change.item || "a change";
    const report = (problems: string[]) =>
      result.problems.push(...problems.map((problem) => `${name}: ${problem}`));
    if (change.action === "add") {
      const { item, problems } = newItem(change.fields, context);
      if (item) result.adds.push(item);
      report(problems);
      continue;
    }
    const id = idOf(change.item);
    const view = id && (await context.viewOf(id));
    if (!id || !view) report(["there's no such item on the trip"]);
    else if (change.action === "remove") result.removals.push(id);
    else {
      const { edit, problems } = editOf(view, change.fields, context);
      if (problems.length > 0 || !edit) report(problems);
      else if (isSame(view, edit)) result.unchanged.push(id);
      else result.edits.push({ id, view, edit });
    }
  }
  return result;
}

/** One change for each item. An item that's also removed only needs removing. */
function mergeEdits(changes: Change[]): Change[] {
  const merged: Change[] = [];
  for (const change of changes) {
    const same = merged.find(
      ({ action, item }) => action !== "add" && change.action !== "add" && item === change.item,
    );
    if (!same) merged.push({ ...change, fields: [...change.fields] });
    else if (change.action === "remove") same.action = "remove";
    else same.fields.push(...change.fields);
  }
  return merged;
}

type Built = { item: ReviewItem | null; problems: string[] };

function newItem(fields: Field[], { timeZone, writer }: ResolveContext): Built {
  const category = categoryIn(fields);
  if (!category) {
    return { item: null, problems: [`category has to be one of ${tripItemCategories.join(", ")}`] };
  }
  const shared = { provider: "", reference: null, people: [], details: [], price: "" };
  const empty: ReviewItem =
    category === "flight"
      ? { ...shared, category, segments: [] }
      : {
          ...shared,
          category,
          kind: "",
          title: "",
          startsLocal: null,
          endsLocal: null,
          timeZone: null,
          endTimeZone: null,
          location: "",
          endLocation: "",
          privateDetails: [],
          summary: "",
        };
  const { item, problems } = withFields(empty, fields);
  if (item?.category === "flight") {
    if (item.segments.length === 0) problems.push("a flight needs at least one leg");
  } else if (item) {
    item.kind ||= item.category;
    if (item.startsLocal || item.endsLocal) item.timeZone ??= timeZone;
  }
  if (item && writer && saysWe(writer.message) && item.people.length === 1) {
    // Haiku now and then puts "we're skiing" down for the writer alone.
    if (maybeSamePerson(item.people[0], writer.name)) item.people = [];
  }
  return checkedItem(item, problems);
}

/** "We're skiing", with nothing about "I" or "me". */
const saysWe = (message: string) =>
  /\b(we|us|our)\b/i.test(message) && !/\b(I|me|my|mine)\b/i.test(message);

function editOf(
  view: EditView,
  fields: Field[],
  { going, writer }: ResolveContext,
): { edit: ItemEdit | null; problems: string[] } {
  const category = fields.some(({ name }) => name === "category") ? categoryIn(fields) : null;
  if (category && (category === "flight") !== (view.item.category === "flight")) {
    return {
      edit: null,
      problems: ["a flight can't become anything else, or the other way round: add it anew"],
    };
  }
  const built = withFields(structuredClone(view.item), fields);
  const { item, problems } = checkedItem(built.item, built.problems);
  if (!item) return { edit: null, problems };
  const isSet = (name: FieldName) => fields.some((field) => field.name === name);
  const kept = {
    reference: view.kept.reference && !isSet("reference"),
    price: view.kept.price && !isSet("price"),
    // Every private value Claude never saw stays.
    privateDetails: view.kept.privateDetails.map(({ index }) => ({ index, value: null })),
  };
  const edit: ItemEdit = { version: view.version, item, kept };
  const on = isSet("people") && going ? whoSaid(item.people, writer?.message ?? "", going) : null;
  if (on) {
    // That's who the plan is for. The names on its booking stay as they were printed.
    item.people = view.item.people;
    if (!sameWho(on, view.who.on)) edit.who = { on, version: view.who.version };
  }
  return { edit, problems };
}

function isSame(view: EditView, { item, kept, who }: ItemEdit): boolean {
  return (
    !who &&
    changedFields(view.item, item).length === 0 &&
    view.kept.reference === kept.reference &&
    view.kept.price === kept.price
  );
}

function checkedItem(item: ReviewItem | null, problems: string[]): Built {
  if (!item) return { item, problems };
  const parsed = reviewItemSchema.safeParse(item);
  if (!parsed.success) return { item: null, problems: [...problems, "it isn't a whole item"] };
  const found = checkReviewItems([parsed.data]).problems.flatMap(({ messages }) => messages);
  const all = [...problems, ...found];
  return { item: all.length > 0 ? null : parsed.data, problems: all };
}

function categoryIn(fields: Field[]): TripItemCategory | null {
  const value = fields
    .findLast(({ name }) => name === "category")
    ?.value.trim()
    .toLowerCase();
  return tripItemCategories.find((category) => category === value) ?? null;
}

type GeneralItem = Exclude<ReviewItem, { category: "flight" }>;
type FlightItem = Extract<ReviewItem, { category: "flight" }>;

const isOneOf = <T extends string>(names: readonly T[], name: string): name is T =>
  (names as readonly string[]).includes(name);

/** Fields that are null when there's nothing in them, not "". */
const NULLABLE = new Set<FieldName>(["startsLocal", "endsLocal", "timeZone", "endTimeZone"]);

function withFields(item: ReviewItem, fields: Field[]): Built {
  const problems: string[] = [];
  // One entry for each person, which together replace who was there.
  const people = fields.flatMap(({ name, value }) =>
    name === "people" ? value.split(/[,;]/).map((person) => person.trim()) : [],
  );
  if (fields.some(({ name }) => name === "people")) item.people = people.filter(Boolean);

  for (const { name, leg, label, value: raw } of fields) {
    const value = raw.trim();
    if (name === "people") continue;
    if (name === "category") {
      const category = generalItemCategories.find((known) => known === value.toLowerCase());
      if (item.category !== "flight" && category) item.category = category;
      continue;
    }
    if (name === "provider" || name === "price") item[name] = value;
    else if (name === "reference") item.reference = value || null;
    else if (name === "detail") item.details = withDetail(item.details, label, value);
    else if (isOneOf(legFields, name)) {
      if (item.category === "flight") setLegField(item, leg, name, value, problems);
      else problems.push(`${name} is only for a flight`);
    } else if (item.category === "flight") {
      // It's named after its airline, so a title says nothing. A time put in the wrong place does.
      if (value && name !== "title" && name !== "kind" && name !== "summary") {
        problems.push(`a flight has no ${name}: use the fields of its legs, or a detail`);
      }
    } else if (isOneOf(generalFields, name)) setField(item, name, label, value);
  }
  return { item, problems };
}

function setField(
  item: GeneralItem,
  name: (typeof generalFields)[number],
  label: string,
  value: string,
) {
  if (name === "privateDetail") {
    if (value) item.privateDetails.push({ label: label.trim() || "Code", value });
  } else Object.assign(item, { [name]: NULLABLE.has(name) ? value || null : value });
}

function setLegField(
  item: FlightItem,
  leg: number,
  name: (typeof legFields)[number],
  value: string,
  problems: string[],
) {
  // With one leg there's no doubt which is meant.
  const position = leg === 0 && item.segments.length <= 1 ? 1 : leg;
  if (position < 1 || position > item.segments.length + 1 || position > 20) {
    problems.push(`${name}: say which leg, from 1 to ${item.segments.length}`);
    return;
  }
  const none = { airport: null, localTime: null, timeZone: null };
  const segment = (item.segments[position - 1] ??= {
    airline: "",
    flightNumber: null,
    departure: { ...none },
    arrival: { ...none },
  });
  if (name === "airline") segment.airline = value;
  else if (name === "flightNumber") segment.flightNumber = value || null;
  else {
    const end = name.startsWith("departure") ? segment.departure : segment.arrival;
    const part = name.replace(/^(departure|arrival)/, "");
    const key = part === "Airport" ? "airport" : part === "Time" ? "localTime" : "timeZone";
    end[key] = value || null;
  }
}

/** Replaces the detail with that label, adds one, or takes it off when there's no value. */
function withDetail(details: GeneralItem["details"], label: string, value: string) {
  const name = label.trim() || "Note";
  const at = details.findIndex((detail) => detail.label.toLowerCase() === name.toLowerCase());
  if (at === -1) return value ? [...details, { label: name, value }] : details;
  return value
    ? details.map((detail, index) => (index === at ? { ...detail, value } : detail))
    : details.filter((_, index) => index !== at);
}
