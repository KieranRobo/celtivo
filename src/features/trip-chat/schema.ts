import { z } from "zod";

import { reviewItemSchema } from "@/features/extraction/items/schema";
import type { ItemEdit } from "@/features/item-editing/schema";
import type { ReviewItem } from "@/features/extraction/items/schema";
import type { TripItemCategory } from "@/features/trip-items/schema";
import type { WhoIsOn } from "@/features/trip-items/who";
import { whoIsOnSchema } from "@/features/whos-on/schema";

// What the browser and the server say to each other in the trip chat. The design is in
// docs/product/trip-chat.md. The conversation lives in the browser: the server keeps only what it changed.

export const MAX_MESSAGE_CHARS = 2_000;
/** How many earlier messages go with a new one. */
export const HISTORY_LENGTH = 10;
export const MAX_CHANGES = 10;
/** Claude calls per trip in 24 hours, apart from the cap on reading emails and uploads. */
export const CHAT_CALLS_PER_DAY = 100;

/** An earlier message, as the browser kept it. `did` is what came of it, in the app's own words. */
const earlier = z.object({
  from: z.enum(["you", "chat"]),
  text: z.string().max(8_000),
  did: z.string().max(4_000),
});
export type Earlier = z.infer<typeof earlier>;

export const chatRequestSchema = z.object({
  /** Made up by the browser, and the same when it tries again. */
  id: z.string(),
  /** Who they say they are, or null when they're just looking: then they can only ask. */
  travellerId: z.string().nullable(),
  message: z.string().trim().min(1),
  history: z.array(earlier).max(HISTORY_LENGTH),
  /** The time on their clock, for when the trip doesn't say where it is. */
  localTime: z.string(),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

/** "Add it as well", on a card about something the trip may already have. */
export const addRequestSchema = z.object({
  travellerId: z.string(),
  /** The message it came from. */
  chatId: z.string(),
  /** The id it will have, so that trying again adds nothing. */
  itemId: z.string(),
  item: reviewItemSchema,
  /** Who they said it's for. */
  who: whoIsOnSchema.nullish(),
  /** The items they were asked about, and said are different. */
  notSameAs: z.array(z.string()).max(200),
});
export type AddRequest = z.infer<typeof addRequestSchema>;

/** An item in a few words, straight from what's stored: never from what Claude wrote. */
export type ItemLine = {
  id: string;
  category: TripItemCategory;
  title: string;
  /** When, where and who for. A flight has one for each leg. */
  lines: string[];
};

/** One field an edit would change. Empty text is nothing. */
export type FieldChange = { name: string; from: string; to: string };

/** A change that waits for a tap. */
export type ChatCard =
  | { type: "edit"; item: ItemLine; edit: ItemEdit; changes: FieldChange[] }
  | { type: "remove"; item: ItemLine }
  | {
      type: "duplicate";
      item: ItemLine;
      review: ReviewItem;
      /** Who they said it's for. Missing in a conversation from before plans had that. */
      who?: WhoIsOn | null;
      matches: ItemLine[];
    };

export type ChatAnswer = {
  outcome: "answered";
  /** Plain text, and Claude's own words. Can be empty when there are changes. */
  reply: string;
  /** The items the reply relies on. */
  uses: ItemLine[];
  added: ItemLine[];
  cards: ChatCard[];
  /** What couldn't be done, in sentences. */
  problems: string[];
  /** They asked for a change without saying who they are, so nothing was changed. */
  needsName: boolean;
};

export type ChatRefusal =
  | "not-found"
  | "invalid"
  | "too-long"
  | "no-traveller"
  | "chat-limit"
  | "busy"
  | "not-configured"
  | "declined"
  | "timeout"
  | "server-error";

export type AddOutcome =
  | { outcome: "added"; item: ItemLine }
  /** Something else like it has appeared since they were asked. */
  | { outcome: "duplicates"; matches: ItemLine[] };
