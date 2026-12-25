"use client";

import { PencilSimpleIcon } from "@phosphor-icons/react";
import { createContext, useContext } from "react";

/** Opens an item's form. Null when this person isn't offered it. */
export const EditContext = createContext<((id: string) => void) | null>(null);

/** Whether to offer editing: only to someone who has said who they are, as with adding something. */
export const useCanEdit = () => useContext(EditContext) !== null;

/** Takes its colour from what it's on. An item can be on the board several times, and each one opens it. */
export function EditButton({ item: { id, title } }: { item: { id: string; title: string } }) {
  const edit = useContext(EditContext);
  if (!edit) return null;
  return (
    <button
      type="button"
      aria-label={`Edit ${title}`}
      onClick={() => edit(id)}
      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-2 border-current bg-transparent px-4 text-[15px] font-bold text-inherit hover:opacity-80 focus-visible:outline-current"
    >
      <PencilSimpleIcon size={17} weight="bold" aria-hidden /> Edit
    </button>
  );
}
