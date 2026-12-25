"use client";

import { ChatCircleTextIcon, XIcon } from "@phosphor-icons/react";
import { Dialog } from "radix-ui";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { useTravellers } from "@/features/travellers/components/traveller-provider";
import { useFloor } from "@/features/trip-live/floor";
import { cn } from "@/lib/utils";

import { restoreConversations, useConversation } from "../conversation";
import { useAsk } from "../use-ask";
import { Composer } from "./composer";
import { ExchangeView } from "./exchange-view";

/**
 * Ask about the trip, or change it, in your own words. The whole screen on a phone. On anything larger it's a
 * panel in the corner, and the board stays usable, as watching it change is the point. The page isn't held
 * while it's open, so everything here has to survive a reload.
 */
export function TripChat({ hasPlans }: { hasPlans: boolean }) {
  const { slug } = useTravellers();
  const { isOpen, exchanges, change } = useConversation(slug);
  const isWide = useIsWide();
  const floor = useFloor();
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const { ask, askAgain, isBusy } = useAsk();

  useEffect(restoreConversations, []);

  // The latest is at the bottom. An answer arriving counts, as it takes more room than "Thinking…".
  const latest = exchanges.at(-1);
  const answered = latest && `${latest.id} ${Boolean(latest.answer)} ${latest.failure}`;
  useEffect(() => {
    const element = log.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [answered, isOpen]);

  const suggest = (text: string) => {
    ask(text);
    input.current?.focus();
  };

  return (
    <Dialog.Root open={isOpen} onOpenChange={(isOpen) => change({ isOpen })} modal={!isWide}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label="Ask about the trip"
          style={{ "--floor": `${floor + 8}px` } as React.CSSProperties}
          className={cn(
            "fixed right-4 bottom-[max(16px,env(safe-area-inset-bottom),var(--floor))] z-30 flex size-15 cursor-pointer items-center justify-center rounded-full border-2 border-ink bg-neutral-100 text-ink shadow-card-lg hover:bg-neutral-300 lg:bottom-4",
            isOpen && "invisible",
          )}
        >
          <ChatCircleTextIcon size={30} weight="bold" aria-hidden />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          // It stays open while the board is used.
          onInteractOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            // On a phone the keyboard would cover the suggestions.
            if (!isWide) return;
            event.preventDefault();
            input.current?.focus();
          }}
          style={{ "--floor": `${floor + 8}px` } as React.CSSProperties}
          className="fixed inset-0 z-40 flex flex-col bg-neutral-100 text-ink sm:inset-auto sm:right-4 sm:bottom-[max(16px,var(--floor))] sm:h-[min(640px,calc(100dvh-max(16px,var(--floor))-16px))] sm:w-[400px] sm:rounded-[30px] sm:border-2 sm:border-ink sm:shadow-card-lg 2xl:bottom-4 2xl:h-[min(640px,calc(100dvh-32px))]"
        >
          <div className="flex items-center gap-1 border-b border-neutral-300 py-2 pr-2 pl-5">
            <Dialog.Title className="m-0 mr-auto text-[22px] tracking-[-0.02em]">
              Ask about the trip
            </Dialog.Title>
            {exchanges.length > 0 && (
              <Button
                variant="ghost"
                disabled={isBusy}
                onClick={() => {
                  change({ exchanges: [] });
                  input.current?.focus();
                }}
              >
                Clear
              </Button>
            )}
            <Dialog.Close asChild>
              <Button variant="ghost" aria-label="Close" className="size-11 px-0">
                <XIcon size={18} weight="bold" />
              </Button>
            </Dialog.Close>
          </div>

          <div
            ref={log}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 [overflow-wrap:anywhere]"
          >
            {exchanges.length === 0 && (
              <Intro
                hasPlans={hasPlans}
                onAsk={suggest}
                onAdd={() => {
                  change({ draft: "Add " });
                  input.current?.focus();
                }}
              />
            )}
            {/* Always there, or screen readers would miss the first answer arriving. */}
            <div role="log" aria-label="Conversation" className="flex flex-col gap-6">
              {exchanges.map((exchange) => (
                <ExchangeView
                  key={exchange.id}
                  exchange={exchange}
                  isLatest={exchange === latest}
                  onAskAgain={(travellerId) => askAgain(exchange, travellerId)}
                />
              ))}
            </div>
          </div>

          <Composer ref={input} isBusy={isBusy} onSend={ask} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Intro({
  hasPlans,
  onAsk,
  onAdd,
}: {
  hasPlans: boolean;
  onAsk: (text: string) => void;
  onAdd: () => void;
}) {
  const chip = "justify-start self-start";
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 mb-2 text-[16px] leading-[1.4]">
        Ask anything about the trip, or say what to add or change: “We&apos;re skiing from 31 Dec to
        4 Jan”. Only you can see this chat. What it changes, everyone sees.
      </p>
      {hasPlans && (
        <Button variant="secondary" className={chip} onClick={() => onAsk("What's next?")}>
          What&apos;s next?
        </Button>
      )}
      <Button variant="secondary" className={chip} onClick={onAdd}>
        Add a plan
      </Button>
      {hasPlans && (
        <Button variant="secondary" className={chip} onClick={() => onAsk("What's missing?")}>
          What&apos;s missing?
        </Button>
      )}
    </div>
  );
}

const WIDE = "(min-width: 640px)";

/** Whether there's room for the board beside the chat. The same width as Tailwind's `sm`. */
function useIsWide(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}
