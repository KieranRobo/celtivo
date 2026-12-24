"use client";

import { XIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { splitNames } from "../schema";

/** A list of names, added one at a time or pasted with commas between them. */
export function NamesInput({
  id,
  names,
  onNamesChange,
  typed,
  onTypedChange,
  isInvalid,
}: {
  id: string;
  names: string[];
  onNamesChange: (names: string[]) => void;
  /** What's in the box but not added yet. The form holds it, so submitting can include it. */
  typed: string;
  onTypedChange: (typed: string) => void;
  isInvalid?: boolean;
}) {
  function add() {
    onNamesChange([...names, ...splitNames(typed)]);
    onTypedChange("");
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex gap-2">
        <Input
          id={id}
          value={typed}
          placeholder="Sam, Aoife, Jack"
          autoComplete="off"
          enterKeyHint="done"
          aria-invalid={isInvalid || undefined}
          onChange={(event) => onTypedChange(event.target.value)}
          onKeyDown={(event) => {
            // Enter adds the name rather than creating the trip, unless there's nothing to add.
            if (event.key !== "Enter" || event.nativeEvent.isComposing || !typed.trim()) return;
            event.preventDefault();
            add();
          }}
        />
        <Button
          variant="secondary"
          className="shrink-0 px-4"
          disabled={!typed.trim()}
          onClick={add}
        >
          Add
        </Button>
      </div>
      {names.length > 0 && (
        <ul aria-label="People added" className="m-0 flex list-none flex-wrap gap-2 p-0">
          {names.map((name, index) => (
            <li
              key={`${index}-${name}`}
              className="flex max-w-full items-center gap-1 rounded-full border border-neutral-300 py-0.5 pr-1 pl-3 text-[14px] text-neutral-900"
            >
              <span className="truncate">{name}</span>
              <Button
                variant="ghost"
                aria-label={`Remove ${name}`}
                className="size-8 shrink-0 rounded-full p-0"
                onClick={() => onNamesChange(names.filter((_, other) => other !== index))}
              >
                <XIcon size={14} />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
