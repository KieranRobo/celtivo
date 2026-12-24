"use client";

import { Dialog } from "radix-ui";

import { boardFont } from "@/components/brand/board-font";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import type { Traveller } from "../schema";
import { AddNameForm } from "./add-name-form";
import { useTravellers } from "./traveller-provider";

/** Asks a browser which traveller it belongs to. */
export function WhoAreYou({
  isOpen,
  closeLabel,
  onClose,
  onPick,
}: {
  isOpen: boolean;
  closeLabel: string;
  onClose: () => void;
  onPick: (traveller: Traveller) => void;
}) {
  const { travellers, you } = useTravellers();
  const isEmpty = travellers.length === 0;

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[color-mix(in_srgb,var(--color-neutral-900)_55%,transparent)]" />
        <Dialog.Content
          // A stray tap shouldn't count as "just looking".
          onInteractOutside={(event) => event.preventDefault()}
          // Outside the page's own element, so it needs the typeface again.
          className={cn(
            boardFont.variable,
            "fixed inset-x-4 top-1/2 z-50 mx-auto flex max-h-[88dvh] max-w-[440px] -translate-y-1/2 flex-col gap-5 overflow-y-auto overscroll-contain rounded-[30px] bg-neutral-100 p-6 font-board text-ink shadow-card-lg sm:p-8",
          )}
        >
          <div>
            <Dialog.Title className="m-0 mb-2 text-[40px] leading-none font-extrabold tracking-[-0.03em]">
              Who are you?
            </Dialog.Title>
            <Dialog.Description className="m-0 text-[16px] leading-[1.4] font-medium">
              {isEmpty
                ? "Nobody is on this trip yet. Add your name so the group can see what you add."
                : "Pick your name so the group can see what you add. This device will remember it."}
            </Dialog.Description>
          </div>

          {!isEmpty && (
            <ul aria-label="Travellers" className="m-0 flex list-none flex-col gap-2 p-0">
              {travellers.map((traveller) => (
                <li key={traveller.id}>
                  <button
                    type="button"
                    aria-current={traveller.id === you?.id || undefined}
                    className="flex min-h-13 w-full cursor-pointer items-center rounded-2xl border-0 bg-ink-raised px-5 text-left text-[20px] font-bold text-neutral-100 hover:bg-ink aria-[current]:bg-trip-stay"
                    onClick={() => onPick(traveller)}
                  >
                    <span className="truncate">{traveller.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <AddNameForm
            label={isEmpty ? "Your name" : "Not on the list? Add your name"}
            button="That's me"
            onAdded={onPick}
          />

          <Dialog.Close asChild>
            <Button variant="ghost" className="min-h-11 self-center px-4">
              {closeLabel}
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
