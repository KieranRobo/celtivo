import { z } from "zod";

import { reviewItemSchema, type ReviewItem } from "@/features/extraction/items/schema";
import type { ItemWho } from "@/features/trip-items/who";
import { whoIsOnSchema } from "@/features/whos-on/schema";

// Editing an item that's on the trip. Anyone in the group may, and a picked name proves nothing, so
// its reference, private details and price never go to the browser. The editor sees that there is one, and
// can leave it, replace it or clear it.

/** A private detail that's stored. `value` is its replacement: null keeps it and "" removes it. */
const keptDetail = z.object({ index: z.int().min(0), value: z.string().nullable() });

const editFields = {
  /** The version these changes were made to. */
  version: z.int(),
  /** The reference, price and private details in here are only those typed in the form. */
  item: reviewItemSchema,
  /** Which stored values to leave as they are. */
  kept: z.object({
    reference: z.boolean(),
    price: z.boolean(),
    privateDetails: z.array(keptDetail).max(200),
  }),
  /** Who it's for, only if that was changed, and the version of that it was changed from. */
  who: z.object({ on: whoIsOnSchema, version: z.int() }).optional(),
};

/** `travellerId` is who they say they are: a label for the log, as with uploads. */
export const editRequestSchema = z.object({ travellerId: z.string(), ...editFields });
export const travellerRequestSchema = z.object({ travellerId: z.string() });

/**
 * "Looks right" on a "Check this". It accepts what that said on the page they had open, and nothing newer:
 * the possible duplicate of `other`, or with none, what our checks found.
 */
export const acceptRequestSchema = z.object({
  travellerId: z.string(),
  version: z.int(),
  other: z.object({ id: z.string(), version: z.int() }).nullable(),
});
export type Acceptance = Omit<z.infer<typeof acceptRequestSchema>, "travellerId">;

/** `kind` is one of our own words for it, never the stored label, which could hold the value itself. */
export type KeptDetail = z.infer<typeof keptDetail> & { kind: string };
export type Kept = { reference: boolean; price: boolean; privateDetails: KeptDetail[] };

/** What the form sends back. */
export type ItemEdit = Omit<z.infer<typeof editRequestSchema>, "travellerId">;

/** An item as its edit form opens. */
export type EditView = {
  version: number;
  item: ReviewItem;
  kept: Kept;
  /** What our checks found wrong with it. */
  issues: string[];
  who: ItemWho;
};

export type EditRefusal =
  | { outcome: "not-found" }
  /** They haven't said who they are, or have been taken off the trip. */
  | { outcome: "no-traveller" }
  | { outcome: "invalid" };

export type SaveOutcome =
  | {
      outcome: "saved";
      /** Something typed where the group reads matched a private value, and was hidden. */
      isTextHidden: boolean;
    }
  /** Someone else saved first. Nothing was changed. */
  | { outcome: "changed"; latest: EditView }
  | { outcome: "deleted" }
  | { outcome: "check-fields"; problems: string[] }
  /** Someone it was to be for isn't going any more. */
  | { outcome: "not-going" }
  | EditRefusal;

export type AcceptOutcome =
  /** The mark is gone, whether this cleared it or something else already had. */
  | { outcome: "accepted" }
  /** One of the items has changed since. Nothing was accepted. */
  | { outcome: "changed" }
  | { outcome: "deleted" }
  | { outcome: "check-fields"; problems: string[] }
  | EditRefusal;

export type DeleteOutcome = { outcome: "deleted" } | EditRefusal;
export type RestoreOutcome = { outcome: "restored" } | EditRefusal;
