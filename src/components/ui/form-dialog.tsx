"use client";

import { XIcon } from "@phosphor-icons/react";
import { Dialog } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "./button";

/** A dialog for a long form: the whole screen on a phone, a panel on anything larger. */
export function FormDialog({
  title,
  isOpen,
  onOpenChange,
  onCloseAutoFocus,
  children,
}: {
  title: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onCloseAutoFocus?: ComponentProps<typeof Dialog.Content>["onCloseAutoFocus"];
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={isOpen} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[color-mix(in_srgb,var(--color-neutral-900)_55%,transparent)]" />
        <Dialog.Content
          aria-describedby={undefined}
          // A stray tap beside a long form shouldn't close it.
          onInteractOutside={(event) => event.preventDefault()}
          onCloseAutoFocus={onCloseAutoFocus}
          className="fixed inset-0 z-50 flex flex-col bg-neutral-100 text-ink sm:inset-x-4 sm:inset-y-auto sm:top-1/2 sm:mx-auto sm:max-h-[92dvh] sm:max-w-[1040px] sm:-translate-y-1/2 sm:rounded-[30px] sm:shadow-card-lg"
        >
          <div className="flex items-center justify-between gap-3 border-b border-neutral-300 py-2 pr-2 pl-5 sm:pl-7">
            <Dialog.Title className="m-0 text-[26px] tracking-[-0.03em]">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" aria-label="Close" className="size-11 px-0">
                <XIcon size={18} />
              </Button>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 sm:px-7">
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
