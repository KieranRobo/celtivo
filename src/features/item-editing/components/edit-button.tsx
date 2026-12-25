"use client";

import { CheckIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { createContext, useContext } from "react";

import type { SharedTripItem } from "@/features/trip-items/schema";
import type { WhoTarget } from "@/features/whos-on/components/who-button";

export type Editing = {
  /** Opens an item's form. */
  edit: (id: string) => void;
  /** Says that what "Check this" is about is fine. `card` holds the button, and keeps the focus. */
  accept: (item: SharedTripItem, card: Element | null) => void;
  /** Opens "Who's on this?" for everything on a card. */
  changeWho: (target: WhoTarget) => void;
  /** Whether that was just done here, which the page won't show until it's refreshed. */
  isAccepted: (item: SharedTripItem) => boolean;
};

/** Null when this person isn't offered any of it. */
export const EditContext = createContext<Editing | null>(null);

/** Whether to offer editing: only to someone who has said who they are, as with adding something. */
export const useCanEdit = () => useContext(EditContext) !== null;

/** Whether an item is still marked "Check this". */
export function useNeedsCheck(item: SharedTripItem): boolean {
  const editing = useContext(EditContext);
  return item.needsCheck && !editing?.isAccepted(item);
}

const BUTTON =
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-2 border-current bg-transparent px-4 text-[15px] font-bold text-inherit hover:opacity-80 focus-visible:outline-current";

/** Clears a "Check this" for everyone. Not offered for what can't be right: that has to be changed. */
export function LooksRightButton({ item }: { item: SharedTripItem }) {
  const editing = useContext(EditContext);
  if (!editing || item.mustFix) return null;
  return (
    <button
      type="button"
      aria-label={`Looks right: ${item.title}`}
      onClick={(event) => editing.accept(item, event.currentTarget.closest("[data-live]"))}
      className={BUTTON}
    >
      <CheckIcon size={17} weight="bold" aria-hidden /> Looks right
    </button>
  );
}

/** Takes its colour from what it's on. An item can be on the board several times, and each one opens it. */
export function EditButton({ item: { id, title } }: { item: { id: string; title: string } }) {
  const editing = useContext(EditContext);
  if (!editing) return null;
  return (
    <button
      type="button"
      aria-label={`Edit ${title}`}
      onClick={() => editing.edit(id)}
      className={BUTTON}
    >
      <PencilSimpleIcon size={17} weight="bold" aria-hidden /> Edit
    </button>
  );
}
