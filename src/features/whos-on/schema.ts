import { z } from "zod";

import type { ItemWho, WhoIsOn } from "@/features/trip-items/who";

// Saying who a plan is for. Anyone on the trip may, as with editing. It decides how big a plan is on each
// person's board and nothing else: everyone still sees everything, and a picked name unlocks nothing.

const travellerIds = z.array(z.string()).max(100);
export const whoIsOnSchema = z.union([z.literal("everyone"), travellerIds]);

/** The booking, or all the bookings on one card, each at the version the person saw. */
const bookings = z
  .array(z.object({ id: z.string(), version: z.int() }))
  .min(1)
  .max(50);
const name = z.string().min(1).max(200);

const whoChangeSchema = z.object({
  bookings,
  on: whoIsOnSchema,
  /** Whose the names on them are: a traveller's id, or `SOMEONE_ELSE`. Remembered for the whole trip. */
  names: z.array(z.object({ name, is: z.string() })).max(50),
});
/** Everything a change replaced, to put it back. Null is what nobody had said. */
const whoUndoSchema = z.object({
  bookings: z
    .array(z.object({ id: z.string(), version: z.int(), on: whoIsOnSchema.nullable() }))
    .max(50),
  names: z.array(z.object({ name, is: z.string().nullable() })).max(50),
});

export const whoRequestSchema = whoChangeSchema.extend({ travellerId: z.string() });
export const undoRequestSchema = whoUndoSchema.extend({ travellerId: z.string() });
export type WhoChange = z.infer<typeof whoChangeSchema>;
export type WhoUndo = z.infer<typeof whoUndoSchema>;

export type WhoRefusal =
  | { outcome: "not-found" }
  /** They haven't said who they are, or have been taken off the trip. */
  | { outcome: "no-traveller" }
  /** Someone in the change isn't going any more. */
  | { outcome: "not-going" }
  | { outcome: "invalid" };

export type WhoOutcome =
  | { outcome: "saved"; undo: WhoUndo }
  /** Someone else said first. Nothing was changed, and this is what they said. */
  | { outcome: "changed"; latest: { id: string; who: ItemWho }[] }
  | WhoRefusal;

export type UndoOutcome = { outcome: "undone" } | { outcome: "changed" } | WhoRefusal;

/** What an upload or edit form says about who it's for. Null leaves it as it is. */
export type WhoAnswer = WhoIsOn | null;
