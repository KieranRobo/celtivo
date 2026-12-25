"use client";

import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

import { useTravellers } from "@/features/travellers/components/traveller-provider";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { useCheckTrip } from "@/features/trip-live/use-trip-status";

import { acceptItem, deleteItem, restoreItem } from "../api";
import { sentence } from "../words";
import { ChangeBar, type Deleted } from "./change-bar";
import { EditContext } from "./edit-button";
import { EditDialog } from "./edit-dialog";

/**
 * Lets anyone who has said who they are change or delete what's on the board, and undo a delete. The
 * open form lives here, above the board, because the board moves an item to another card as time passes.
 */
export function ItemEditor({ children }: { children: ReactNode }) {
  const { slug, you, withTraveller, update } = useTravellers();
  const checkTrip = useCheckTrip(slug);
  const [openId, setOpenId] = useState<string | null>(null);
  /** What was deleted on this page and can be put back, latest last. */
  const [deleted, setDeleted] = useState<Deleted[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const isDeleting = useRef(false);
  /** The marks cleared on this page, by `markOf`. */
  const [accepted, setAccepted] = useState<string[]>([]);
  const isAccepting = useRef(false);

  const open = (id: string) => {
    setNote(null);
    setOpenId(id);
  };

  /** Returns why it couldn't be deleted, or null when it was. */
  async function remove(item: Deleted): Promise<string | null> {
    if (!you) return "Say who you are first, then try again.";
    const { outcome } = await deleteItem(slug, item.id, you.id);
    if (outcome === "no-traveller") return outcome;
    if (outcome === "invalid") throw new Error(outcome);
    if (outcome === "deleted")
      setDeleted((all) => [...all.filter(({ id }) => id !== item.id), item]);
    isDeleting.current = true;
    setOpenId(null);
    checkTrip();
    return null;
  }

  /** "Looks right". The mark goes at once, from both items of a pair, and the page then catches up. */
  async function accept(item: SharedTripItem, card: Element | null) {
    if (!you || isAccepting.current) return;
    isAccepting.current = true;
    try {
      const { id, title, version, duplicate } = item;
      const result = await acceptItem(slug, id, you.id, { version, other: duplicate });
      switch (result.outcome) {
        case "accepted":
          flushSync(() => {
            setAccepted((all) => [...all, markOf(item)]);
            setNote(
              duplicate
                ? `Marked ${title} as right, and the item it matched.`
                : `Marked ${title} as right.`,
            );
          });
          // The button they pressed has gone, so carry on from the next one on the same card.
          (card?.querySelector<HTMLElement>("summary, button") ?? bar.current)?.focus();
          break;
        case "changed":
          setNote(`${title} has just changed. Have another look at it.`);
          break;
        case "check-fields":
          setNote(`Use Edit to put this right first. ${result.problems.map(sentence).join(" ")}`);
          break;
        case "deleted":
        case "not-found":
          setNote(`${title} isn't on the trip any more.`);
          break;
        case "no-traveller":
          // They were taken off the trip. Dropping them asks who they are again.
          update((all) => all.filter((one) => one.id !== you.id));
          setNote("Say who you are, then try again.");
          break;
        case "invalid":
          throw new Error(result.outcome);
      }
      checkTrip();
    } catch {
      setNote("That didn't get through. Check your connection and try again.");
    }
    isAccepting.current = false;
  }

  const undo = ({ id, title }: Deleted) =>
    withTraveller(async (you) => {
      try {
        const { outcome } = await restoreItem(slug, id, you.id);
        if (outcome !== "restored") throw new Error(outcome);
        setDeleted((all) => all.filter((one) => one.id !== id));
        setNote(`Put back ${title}.`);
        checkTrip();
      } catch {
        setNote(`Couldn't put back ${title}. Check your connection and try again.`);
      }
      // The button they pressed has gone, or is for something else now.
      bar.current?.focus();
    });

  return (
    <EditContext
      value={
        you ? { edit: open, accept, isAccepted: (item) => accepted.includes(markOf(item)) } : null
      }
    >
      {children}
      {openId && (
        <EditDialog
          key={openId}
          id={openId}
          onClose={() => setOpenId(null)}
          onSaved={(note) => {
            setNote(note);
            setOpenId(null);
            checkTrip();
          }}
          onDelete={remove}
          onClosed={(event) => {
            // The button that opened it is about to go, so carry on from Undo.
            if (!isDeleting.current) return;
            isDeleting.current = false;
            event.preventDefault();
            bar.current?.querySelector("button")?.focus();
          }}
        />
      )}
      <ChangeBar
        ref={bar}
        note={note}
        deleted={deleted.at(-1)}
        onUndo={undo}
        onDismiss={() => {
          setNote(null);
          setDeleted([]);
        }}
      />
    </EditContext>
  );
}

/** What one "Check this" is about: a pair of items, or one item's own issues, as they are now. */
const markOf = ({ id, version, duplicate }: SharedTripItem) =>
  [{ id, version }, ...(duplicate ? [duplicate] : [])]
    .map((one) => `${one.id}:${one.version}`)
    .sort()
    .join();
