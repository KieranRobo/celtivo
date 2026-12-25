import { eq } from "drizzle-orm";

import { db, type Transaction } from "@/db";
import { trips } from "@/db/schema";
import { lockTrip } from "@/features/ai-usage/repository";
import { isOnTrip } from "@/features/travellers/repository";
import { changedFields } from "@/features/trip-items/changed-fields";
import { editedFields, logItems } from "@/features/trip-items/log";
import {
  dismissDuplicate,
  findItem,
  hideForGood,
  listTripSecrets,
  setDeleted,
  updateItem,
  type EditableItem,
} from "@/features/trip-items/repository";
import { sameWho, whoOf } from "@/features/trip-items/who";
import { isUuid } from "@/features/uploads/input";
import { toReviewItem } from "@/features/uploads/review";
import { checkChoice, readWhoFacts, saveChoice } from "@/features/whos-on/store";
import { log, tagLog } from "@/lib/log";

import { acceptAsIs, applyEdit, droppedSecrets, toEditView } from "./edit";
import type {
  Acceptance,
  AcceptOutcome,
  DeleteOutcome,
  EditRefusal,
  EditView,
  ItemEdit,
  RestoreOutcome,
  SaveOutcome,
} from "./schema";

/** Which item, by the trip's link and its own id. Every query is limited to both. */
export type ItemRef = { slug: string; id: string };

const findTrip = (tx: Transaction | typeof db, slug: string) =>
  tx.query.trips.findFirst({ columns: { id: true }, where: eq(trips.slug, slug) });

/** An item for its edit form, without its private values. */
export async function getEditView({ slug, id }: ItemRef): Promise<EditView | null> {
  const trip = isUuid(id) && (await findTrip(db, slug));
  const found = trip && (await findItem(db, trip.id, id));
  if (!found || found.isDeleted) return null;
  return editViewOf(db, trip.id, id, found);
}

async function editViewOf(
  tx: Transaction | typeof db,
  tripId: string,
  id: string,
  { item, version }: EditableItem,
): Promise<EditView> {
  const { choices, travellers, known } = await readWhoFacts(tx, tripId);
  return {
    ...toEditView(item, version, await listTripSecrets(tripId, tx)),
    who: whoOf(item, choices.get(id), travellers, known),
  };
}

/** Runs a change with the trip locked, for someone on its list of travellers. */
async function change<T>(
  { slug, id }: ItemRef,
  travellerId: string,
  run: (tx: Transaction, tripId: string, found: EditableItem) => Promise<T>,
): Promise<T | EditRefusal> {
  if (!isUuid(id)) return { outcome: "not-found" };
  return db.transaction(async (tx) => {
    const trip = await findTrip(tx, slug);
    if (!trip) return { outcome: "not-found" };
    tagLog({ trip: trip.id });
    await lockTrip(tx, trip.id);
    if (!isUuid(travellerId) || !(await isOnTrip(tx, trip.id, travellerId))) {
      return { outcome: "no-traveller" };
    }
    const found = await findItem(tx, trip.id, id);
    if (!found) return { outcome: "not-found" };
    tagLog({ item: id, traveller: travellerId });
    return run(tx, trip.id, found);
  });
}

/** Saves an edit, unless someone else has changed the item since the form was opened. */
export async function saveEdit(
  ref: ItemRef,
  travellerId: string,
  edit: ItemEdit,
): Promise<SaveOutcome> {
  let done: { before: EditableItem["item"]; after: EditableItem["item"] } | undefined;
  const result = await change(ref, travellerId, async (tx, tripId, found): Promise<SaveOutcome> => {
    if (found.isDeleted) return { outcome: "deleted" };
    const { item: before, version } = found;
    const secrets = await listTripSecrets(tripId, tx);
    const latest = await editViewOf(tx, tripId, ref.id, found);
    const isWhoLate =
      edit.who && edit.who.version !== latest.who.version && !sameWho(edit.who.on, latest.who.on);
    if (edit.version !== version || isWhoLate) return { outcome: "changed", latest };
    const { travellers } = await readWhoFacts(tx, tripId);
    const who = edit.who && checkChoice(edit.who.on, travellers);
    if (who === null) return { outcome: "not-going" };
    // A flight has legs and nothing else does, so one can't become the other.
    if ((edit.item.category === "flight") !== (before.category === "flight")) {
      return { outcome: "invalid" };
    }

    const { item: after, problems, isTextHidden } = applyEdit(before, edit, secrets);
    if (problems.length > 0) return { outcome: "check-fields", problems };

    if (who) await saveChoice(tx, tripId, ref.id, who);
    // Saying who it's for isn't an edit of the booking, which would stop it being read again.
    const isOnlyWho =
      who !== undefined &&
      before.issues.length === 0 &&
      changedFields(toReviewItem(before), toReviewItem(after)).length === 0;
    if (isOnlyWho) return { outcome: "saved", isTextHidden };

    await updateItem(tx, ref.id, before, after);
    const dropped = droppedSecrets(before, after);
    if (dropped) await hideForGood(tx, tripId, dropped);
    done = { before, after };
    return { outcome: "saved", isTextHidden };
  });

  if (done) {
    const edited = editedFields([toReviewItem(done.before)], [toReviewItem(done.after)]);
    logItems("item.edited", [done.after], () => ({ edited }));
  }
  return result;
}

/**
 * "Looks right": clears the one thing a "Check this" was about, for everyone. For a possible duplicate
 * that's remembered for the two items. What our checks found is accepted by saving the item as it is.
 */
export async function acceptItem(
  ref: ItemRef,
  travellerId: string,
  { version, other }: Acceptance,
): Promise<AcceptOutcome> {
  let isCleared = false;
  const result = await change(
    ref,
    travellerId,
    async (tx, tripId, found): Promise<AcceptOutcome> => {
      if (found.isDeleted) return { outcome: "deleted" };
      if (other) {
        const done = await dismissDuplicate(tx, tripId, { id: ref.id, version }, other);
        if (done === "changed") return { outcome: "changed" };
        isCleared = done === "dismissed";
        return { outcome: "accepted" };
      }
      if (found.item.issues.length === 0) return { outcome: "accepted" };
      if (found.version !== version) return { outcome: "changed" };
      const { item, problems } = acceptAsIs(found.item, await listTripSecrets(tripId, tx));
      if (problems.length > 0) return { outcome: "check-fields", problems };
      await updateItem(tx, ref.id, found.item, item);
      isCleared = true;
      return { outcome: "accepted" };
    },
  );
  if (isCleared) log.info("item.accepted", { was: other ? "duplicate" : "issues" });
  return result;
}

/** Takes an item off the trip. It can be put back, and doing it twice changes nothing. */
export async function deleteItem(ref: ItemRef, travellerId: string): Promise<DeleteOutcome> {
  const result = await change(ref, travellerId, async (tx): Promise<DeleteOutcome> => {
    await setDeleted(tx, ref.id, true);
    return { outcome: "deleted" };
  });
  if (result.outcome === "deleted") log.info("item.deleted");
  return result;
}

export async function restoreItem(ref: ItemRef, travellerId: string): Promise<RestoreOutcome> {
  const result = await change(ref, travellerId, async (tx): Promise<RestoreOutcome> => {
    await setDeleted(tx, ref.id, false);
    return { outcome: "restored" };
  });
  if (result.outcome === "restored") log.info("item.restored");
  return result;
}
