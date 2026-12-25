"use client";

import { UsersIcon } from "@phosphor-icons/react";
import { useContext } from "react";

import { EditContext } from "@/features/item-editing/components/edit-button";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { cn } from "@/lib/utils";

/** What a card is about, to say who it's for. */
export type WhoTarget = {
  title: string;
  /** "Wed 30 Dec, 10:00, lands 13:10" */
  when: string;
  /** Every booking on the card. */
  bookings: SharedTripItem[];
};

const PILL =
  "mt-2.5 mb-1.5 inline-flex min-h-11 max-w-full items-center gap-2 rounded-full pr-4 pl-3 text-left text-[16px] leading-[1.2] font-bold text-inherit";

/** Who a plan is for, on its card. Tapping it changes that. Takes its colour from what it's on. */
export function WhoButton({ label, target }: { label: string | null; target: WhoTarget }) {
  const editing = useContext(EditContext);
  const content = (
    <>
      <UsersIcon size={20} weight="bold" className="shrink-0" aria-hidden />
      <span className="min-w-0 [overflow-wrap:anywhere]">{label ?? "Who's this for?"}</span>
    </>
  );
  // Someone just looking can't answer, so they aren't asked.
  if (!editing) return label && <p className={cn(PILL, "bg-current/15")}>{content}</p>;
  return (
    <button
      type="button"
      // "Looks right" passes the focus on to what comes after it, which this doesn't.
      data-who
      aria-label={
        label ? `${label}. Change who's on ${target.title}` : `Who's this for? ${target.title}`
      }
      onClick={() => editing.changeWho(target)}
      className={cn(
        PILL,
        "cursor-pointer hover:opacity-80 focus-visible:outline-current",
        label ? "border-0 bg-current/15" : "border-2 border-dashed border-current bg-transparent",
      )}
    >
      {content}
    </button>
  );
}

/** The same without the words, on a row that already leads with the name. */
export function WhoIconButton({ target }: { target: WhoTarget }) {
  const editing = useContext(EditContext);
  if (!editing) return null;
  return (
    <button
      type="button"
      aria-label={`Change who's on ${target.title}`}
      onClick={() => editing.changeWho(target)}
      className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-ink-raised text-neutral-100 hover:opacity-80 focus-visible:outline-current"
    >
      <UsersIcon size={20} weight="bold" aria-hidden />
    </button>
  );
}
