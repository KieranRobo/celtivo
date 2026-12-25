"use client";

import { XIcon } from "@phosphor-icons/react";
import type { Ref } from "react";

import { useFloorRef } from "@/features/trip-live/floor";
import type { WhoUndo } from "@/features/whos-on/schema";

export type Deleted = { id: string; title: string };
/** A delete, or with `who`, a change to who it's for: what that now says and how to put it back. */
export type Undoable = Deleted & { who?: { says: string; undo: WhoUndo } };

/**
 * What just happened, with Undo after a delete or a change to who a plan is for. It stays until it's dismissed: a timer would beat
 * anyone who reads slowly or is on a poor connection.
 */
export function ChangeBar({
  ref,
  note,
  last,
  onUndo,
  onDismiss,
}: {
  ref: Ref<HTMLDivElement>;
  note: string | null;
  /** The latest thing that can be undone. */
  last?: Undoable;
  onUndo: (last: Undoable) => void;
  onDismiss: () => void;
}) {
  const isShown = note !== null || last !== undefined;
  const floor = useFloorRef("change-bar");
  return (
    <div
      ref={ref}
      tabIndex={-1}
      // Above "Reading 1 email…", which floats at the very bottom.
      className="pointer-events-none fixed inset-x-3 bottom-[max(68px,calc(env(safe-area-inset-bottom)+60px))] z-30 flex justify-center outline-none"
    >
      <div
        ref={floor}
        className={
          isShown
            ? "pointer-events-auto flex max-w-[560px] items-center gap-1 rounded-3xl border-2 border-ink bg-neutral-100 py-1 pr-1 pl-5 text-[15px] leading-[1.35] font-bold text-ink"
            : undefined
        }
      >
        {/* Always there, or screen readers would miss the words arriving. */}
        <div role="status" className="min-w-0 break-words">
          {note && <p className="m-0 py-1.5">{note}</p>}
          {last && <p className="m-0 py-1.5">{last.who?.says ?? `Deleted ${last.title}.`}</p>}
        </div>
        {last && (
          <button
            type="button"
            aria-label={last.who ? `Undo who's on ${last.title}` : `Undo deleting ${last.title}`}
            onClick={() => onUndo(last)}
            className="min-h-11 shrink-0 cursor-pointer rounded-full border-0 bg-transparent px-4 font-extrabold text-ink underline underline-offset-3 focus-visible:outline-ink"
          >
            Undo
          </button>
        )}
        {isShown && (
          <button
            type="button"
            aria-label="Dismiss"
            onClick={onDismiss}
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-ink focus-visible:outline-ink"
          >
            <XIcon size={18} weight="bold" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
