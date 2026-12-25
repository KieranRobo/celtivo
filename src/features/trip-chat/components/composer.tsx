"use client";

import { ArrowUpIcon } from "@phosphor-icons/react";
import type { Ref } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useTravellers } from "@/features/travellers/components/traveller-provider";
import { requestAdd } from "@/features/uploads/add-request";

import { useConversation } from "../conversation";
import { MAX_MESSAGE_CHARS } from "../schema";

/** Where the message is typed. What's typed is kept with the conversation, so a reload doesn't lose it. */
export function Composer({
  ref,
  isBusy,
  onSend,
}: {
  ref: Ref<HTMLTextAreaElement>;
  isBusy: boolean;
  onSend: (text: string) => void;
}) {
  const { slug } = useTravellers();
  const { draft, change } = useConversation(slug);
  const text = draft.trim();
  const isTooLong = text.length > MAX_MESSAGE_CHARS;

  const send = () => {
    if (!text || isBusy || isTooLong) return;
    change({ draft: "" });
    onSend(text);
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="flex flex-col gap-2 border-t border-neutral-300 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]"
    >
      {isTooLong && (
        <div role="alert" className="flex flex-wrap items-center gap-x-2 text-[15px]">
          <span>That&apos;s long for a message. “Add” is made for whole bookings and chats.</span>
          <Button
            variant="secondary"
            onClick={() => {
              change({ isOpen: false });
              requestAdd("text");
            }}
          >
            Open Add
          </Button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <Textarea
          ref={ref}
          aria-label="Your message"
          placeholder="Ask, or say what to change"
          rows={1}
          enterKeyHint="send"
          value={draft}
          onChange={(event) => change({ draft: event.target.value })}
          onKeyDown={(event) => {
            // Enter also picks a word while typing in, say, Japanese.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            send();
          }}
          className="field-sizing-content max-h-36 resize-none"
        />
        <Button
          type="submit"
          aria-label="Send"
          // Not `disabled`, which would drop the focus while an answer is on its way.
          aria-disabled={!text || isBusy || isTooLong}
          className="size-12 shrink-0 px-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
        >
          <ArrowUpIcon size={22} weight="bold" aria-hidden />
        </Button>
      </div>
    </form>
  );
}
