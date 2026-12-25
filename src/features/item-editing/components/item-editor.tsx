"use client";

import { useRef, useState, type ReactNode } from "react";

import { useTravellers } from "@/features/travellers/components/traveller-provider";
import { useCheckTrip } from "@/features/trip-live/use-trip-status";

import { deleteItem, restoreItem } from "../api";
import { ChangeBar, type Deleted } from "./change-bar";
import { EditContext } from "./edit-button";
import { EditDialog } from "./edit-dialog";

/**
 * Lets anyone who has said who they are change or delete what's on the board, and undo a delete. The
 * open form lives here, above the board, because the board moves an item to another card as time passes.
 */
export function ItemEditor({ children }: { children: ReactNode }) {
  const { slug, you, withTraveller } = useTravellers();
  const checkTrip = useCheckTrip(slug);
  const [openId, setOpenId] = useState<string | null>(null);
  /** What was deleted on this page and can be put back, latest last. */
  const [deleted, setDeleted] = useState<Deleted[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const isDeleting = useRef(false);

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
    <EditContext value={you ? open : null}>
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
