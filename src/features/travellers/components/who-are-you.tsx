"use client";

import { Dialog } from "radix-ui";

import { Button } from "@/components/ui/button";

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
          className="fixed inset-x-4 top-1/2 z-50 mx-auto flex max-h-[88dvh] max-w-[440px] -translate-y-1/2 flex-col gap-5 overflow-y-auto overscroll-contain rounded-lg bg-neutral-100 p-6 shadow-card-lg"
        >
          <div>
            <Dialog.Title className="m-0 mb-1.5 text-[22px] text-neutral-900">
              Who are you?
            </Dialog.Title>
            <Dialog.Description className="m-0 text-[14px] leading-[22px] text-neutral-700">
              {isEmpty
                ? "Nobody is on this trip yet. Add your name so the group can see what you add."
                : "Pick your name so the group can see what you add. This device will remember it."}
            </Dialog.Description>
          </div>

          {!isEmpty && (
            <ul aria-label="Travellers" className="m-0 flex list-none flex-col gap-2 p-0">
              {travellers.map((traveller) => (
                <li key={traveller.id}>
                  <Button
                    size="lg"
                    variant="secondary"
                    aria-current={traveller.id === you?.id || undefined}
                    className="w-full justify-start aria-[current]:border-accent-600 aria-[current]:bg-accent-100"
                    onClick={() => onPick(traveller)}
                  >
                    <span className="truncate">{traveller.name}</span>
                  </Button>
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
