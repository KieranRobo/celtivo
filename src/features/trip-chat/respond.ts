import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

import { db, type Transaction } from "@/db";
import { trips, tripItems } from "@/db/schema";
import { chatCallsToday, lockTrip, logAiCall } from "@/features/ai-usage/repository";
import { PermanentExtractionError } from "@/features/extraction/ai";
import type { ReviewItem } from "@/features/extraction/items/schema";
import { getEditView } from "@/features/item-editing/repository";
import { isOnTrip, listTravellers } from "@/features/travellers/repository";
import { logItems } from "@/features/trip-items/log";
import {
  addChatItems,
  dismissMatches,
  findChatItems,
  listHidden,
  listSharedItems,
  matchesOnTrip,
  type AddedItem,
} from "@/features/trip-items/repository";
import type { SharedTripItem } from "@/features/trip-items/schema";
import type { WhoIsOn } from "@/features/trip-items/who";
import { isUuid, uploadTime } from "@/features/uploads/input";
import { checkReviewItems } from "@/features/uploads/review";
import { changeWho } from "@/features/whos-on/repository";
import { checkChoice, listKnownNames, readWhoFacts } from "@/features/whos-on/store";
import { describeError, log, tagLog } from "@/lib/log";

import type { Resolved } from "./changes";
import { converse, MAX_CALLS_PER_MESSAGE } from "./claude";
import { editChanges, itemLine, reviewLine, type Asking } from "./lines";
import { knownTimeZone, shortIds } from "./prompt";
import {
  CHAT_CALLS_PER_DAY,
  MAX_CHANGES,
  MAX_MESSAGE_CHARS,
  type AddOutcome,
  type AddRequest,
  type ChatAnswer,
  type ChatCard,
  type ChatRefusal,
  type ChatRequest,
  type ItemLine,
} from "./schema";
import { whoSaid } from "./who";

/** Answers take a few seconds. Cloudflare gives up on a response after 100. */
const TIMEOUT_MS = 75_000;

const NOTHING: Omit<ChatAnswer, "outcome"> = {
  reply: "",
  uses: [],
  added: [],
  cards: [],
  problems: [],
  needsName: false,
};
const answered = (parts: Partial<ChatAnswer>): ChatAnswer => ({
  outcome: "answered",
  ...NOTHING,
  ...parts,
});

const findTrip = (slug: string) =>
  db.query.trips.findFirst({
    columns: { id: true, name: true, destination: true, roughDates: true },
    where: eq(trips.slug, slug),
  });

/**
 * Answers a chat message. New items are saved at once. Edits, removals and possible duplicates come back as
 * cards, and nothing happens to those until someone taps. What was said isn't stored or logged.
 */
export async function respond(
  slug: string,
  { id, travellerId, message, history, localTime }: ChatRequest,
): Promise<ChatAnswer | ChatRefusal> {
  if (!isUuid(id)) return "invalid";
  if (message.length > MAX_MESSAGE_CHARS) return "too-long";
  const trip = await findTrip(slug);
  if (!trip) return "not-found";
  tagLog({ trip: trip.id, chat: id });
  const travellers = await listTravellers(trip);
  const you = travellers.find((traveller) => traveller.id === travellerId) ?? null;
  if (travellerId !== null && !you) return "no-traveller";
  const asking: Asking = { travellers, youId: you?.id };

  // Sent again because our answer got lost. What it added stays added, and isn't paid for twice.
  const before = await findChatItems(db, trip.id, id);
  if (before.length > 0) return answered({ added: await linesOf(trip.id, before, asking) });
  const callsLeft = CHAT_CALLS_PER_DAY - (await chatCallsToday(trip.id));
  if (callsLeft <= 0) return "chat-limit";

  const began = Date.now();
  const [items, hidden, known] = await Promise.all([
    listSharedItems(trip.id),
    listHidden(trip.id),
    listKnownNames(trip.id),
  ]);
  const now = new Date();
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let result;
  try {
    result = await converse(
      {
        trip: { ...trip, travellers, items, hidden },
        you: you?.name ?? null,
        message,
        history,
        now,
        localTime: uploadTime(localTime, now),
      },
      {
        ids: shortIds(items),
        timeZone: knownTimeZone(items),
        going: { travellers, known },
        viewOf: (itemId) => getEditView({ slug, id: itemId }),
      },
      {
        signal,
        // What someone who's just looking asks to change isn't used, so it needn't be right.
        maxCalls: you ? Math.min(callsLeft, MAX_CALLS_PER_MESSAGE) : 1,
        onCall: (usage) => logAiCall({ tripId: trip.id, purpose: "chat", usage }),
      },
    );
  } catch (error) {
    log.error("chat.failed", { error: describeError(error), ms: Date.now() - began });
    if (signal.aborted) return "timeout";
    return error instanceof PermanentExtractionError ? "declined" : "server-error";
  }

  const { answer, resolved, calls } = result;
  const record = (added: number, duplicates: number) =>
    log.info("chat.answered", {
      traveller: you?.id,
      chars: message.length,
      history: history.length,
      calls,
      uses: resolved.uses.length,
      added,
      duplicates,
      edits: resolved.edits.map((edit) => edit.id),
      removals: resolved.removals,
      problems: resolved.problems.length,
      ms: Date.now() - began,
    });

  if (!you) {
    record(0, 0);
    if (asksForChange(resolved)) return answered({ needsName: true });
    return answered({ reply: answer.reply, uses: linesFor(resolved.uses, items, asking) });
  }

  const saved = await saveAdds(
    { tripId: trip.id, chatId: id, travellerId: you.id },
    resolved.adds,
    message,
  );
  // As the page will show them, with anything private hidden.
  const latest = resolved.adds.length > 0 ? await listSharedItems(trip.id) : items;
  const cards: ChatCard[] = [
    ...saved.duplicates.map(({ review, who, matches }): ChatCard => {
      return {
        type: "duplicate",
        item: reviewLine(randomUUID(), review, who, asking),
        review,
        who,
        matches: linesFor(matches, latest, asking),
      };
    }),
    ...resolved.edits.flatMap(({ id, view, edit }) =>
      linesFor([id], latest, asking).map((item): ChatCard => ({
        type: "edit",
        item,
        edit,
        changes: editChanges(view, edit, asking),
      })),
    ),
    ...linesFor(resolved.removals, latest, asking).map((item): ChatCard => ({
      type: "remove",
      item,
    })),
  ];
  record(saved.added.length, saved.duplicates.length);

  const problems = problemsOf(resolved, latest);
  const added = linesFor(saved.added, latest, asking);
  const isEmpty = !answer.reply && added.length + cards.length + problems.length === 0;
  return answered({
    reply: isEmpty ? "I'm not sure what you'd like. Could you say it another way?" : answer.reply,
    uses: linesFor(resolved.uses, latest, asking),
    added,
    cards,
    problems,
  });
}

const asksForChange = ({ adds, edits, removals, unchanged, problems }: Resolved) =>
  adds.length + edits.length + removals.length + unchanged.length + problems.length > 0;

const linesFor = (ids: string[], items: SharedTripItem[], asking?: Asking): ItemLine[] =>
  ids.flatMap((id) => items.filter((item) => item.id === id).map((item) => itemLine(item, asking)));

async function linesOf(
  tripId: string,
  found: { id: string; isDeleted: boolean }[],
  asking: Asking,
) {
  const ids = found.flatMap(({ id, isDeleted }) => (isDeleted ? [] : id));
  return linesFor(ids, await listSharedItems(tripId), asking);
}

/** What couldn't be done, for the person. The problems themselves are worded for Claude. */
function problemsOf({ problems, unchanged, isCutShort }: Resolved, items: SharedTripItem[]) {
  return [
    ...linesFor(unchanged, items).map(({ title }) => `${title} says that already.`),
    problems.length > 0 &&
      "I couldn't work out all of that. Try saying it another way, or use Add or Edit on the page.",
    isCutShort &&
      `That's more than ${MAX_CHANGES} changes, so these are the first ${MAX_CHANGES}. Ask again for the rest.`,
  ].filter((text) => text !== false);
}

type Saved = {
  added: string[];
  /** Left out until someone says they aren't the same as what's there. */
  duplicates: { review: ReviewItem; who: WhoIsOn | null; matches: string[] }[];
};

async function saveAdds(
  source: { tripId: string; chatId: string; travellerId: string },
  adds: ReviewItem[],
  message: string,
): Promise<Saved> {
  const { tripId, chatId } = source;
  if (adds.length === 0) return { added: [], duplicates: [] };
  const { items } = checkReviewItems(adds);
  let fresh: AddedItem[] = [];
  const saved = await db.transaction(async (tx): Promise<Saved> => {
    await lockTrip(tx, tripId);
    // The same message may have been sent twice, and both asked Claude.
    const before = await findChatItems(tx, tripId, chatId);
    if (before.length > 0) {
      return { added: before.flatMap((one) => (one.isDeleted ? [] : one.id)), duplicates: [] };
    }
    const matches = await matchesOnTrip(tx, tripId, items);
    const going = await readWhoFacts(tx, tripId);
    const each = items.map((item, index) => ({
      id: randomUUID(),
      item,
      on: whoSaid(item.people, message, going),
      isNew: matches[index].length === 0,
    }));
    const added = each.filter(({ isNew }) => isNew);
    fresh = await addChatItems(tx, source, added);
    for (const { id, on } of added) await sayWho(tx, tripId, id, on);
    return {
      added: fresh.map(({ id }) => id),
      duplicates: adds.flatMap((review, index) =>
        matches[index].length > 0
          ? [{ review, who: each[index].on, matches: matches[index].map(({ id }) => id) }]
          : [],
      ),
    };
  });
  logAdded(fresh);
  return saved;
}

/** Nothing is stored when nobody said who a new item is for: the trip asks. */
async function sayWho(tx: Transaction, tripId: string, id: string, on: WhoIsOn | null) {
  if (on) await changeWho(tx, tripId, { bookings: [{ id, version: 0 }], on, names: [] });
}

const logAdded = (added: AddedItem[]) =>
  logItems(
    "item.added",
    added.map(({ item }) => item),
    (index) => ({ item: added[index].id }),
  );

/** "Add it as well": adds what the chat held back, and remembers that it isn't what it matched. */
export async function addAnyway(
  slug: string,
  { travellerId, chatId, itemId, item, who, notSameAs }: AddRequest,
): Promise<AddOutcome | ChatRefusal> {
  if (!isUuid(chatId) || !isUuid(itemId)) return "invalid";
  if (!isUuid(travellerId)) return "no-traveller";
  const trip = await findTrip(slug);
  if (!trip) return "not-found";
  tagLog({ trip: trip.id, chat: chatId, traveller: travellerId });
  const { items, problems } = checkReviewItems([item]);
  if (problems.length > 0) return "invalid";

  let fresh: AddedItem[] = [];
  const unseen = await db.transaction(async (tx) => {
    await lockTrip(tx, trip.id);
    if (!(await isOnTrip(tx, trip.id, travellerId))) return "no-traveller";
    const known = await tx.query.tripItems.findFirst({
      columns: { tripId: true },
      where: eq(tripItems.id, itemId),
    });
    if (known) return known.tripId === trip.id ? [] : "invalid";
    const [matches] = await matchesOnTrip(tx, trip.id, items);
    const ids = matches.map(({ id }) => id);
    if (ids.some((id) => !notSameAs.includes(id))) return ids;
    const source = { tripId: trip.id, chatId, travellerId };
    fresh = await addChatItems(tx, source, [{ id: itemId, item: items[0] }]);
    // If someone in it has left since, it's added all the same.
    const { travellers } = await readWhoFacts(tx, trip.id);
    await sayWho(tx, trip.id, itemId, who ? checkChoice(who, travellers) : null);
    await dismissMatches(tx, trip.id, [{ id: itemId, matches: ids }]);
    return [];
  });
  if (typeof unseen === "string") return unseen;
  const asking: Asking = { travellers: await listTravellers(trip), youId: travellerId };
  const latest = await listSharedItems(trip.id);
  if (unseen.length > 0)
    return { outcome: "duplicates", matches: linesFor(unseen, latest, asking) };
  logAdded(fresh);
  // Added before, and taken off since: it still went through.
  const [line = reviewLine(itemId, item, who, asking)] = linesFor([itemId], latest, asking);
  return { outcome: "added", item: line };
}
