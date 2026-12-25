"use client";

import { useTravellers } from "@/features/travellers/components/traveller-provider";
import { useCheckTrip } from "@/features/trip-live/use-trip-status";
import { newUploadId } from "@/features/uploads/secret";
import { localTime } from "@/features/uploads/api";

import { ChatRefused, sendMessage } from "./api";
import { historyOf, useConversation, type Exchange } from "./conversation";

/** Sends messages, one at a time, and keeps what comes back. */
export function useAsk() {
  const { slug, you, update: updateTravellers } = useTravellers();
  const checkTrip = useCheckTrip(slug);
  const { exchanges, add, update } = useConversation(slug);
  const isBusy = exchanges.some(({ answer, failure }) => !answer && !failure);

  async function send({ id, message }: Exchange, travellerId: string | null, before: Exchange[]) {
    try {
      const answer = await sendMessage(slug, {
        id,
        travellerId,
        message,
        history: historyOf(before),
        localTime: localTime(new Date()),
      });
      update(id, () => ({ answer }));
    } catch (error) {
      const failure = error instanceof ChatRefused ? error.reason : "connection";
      update(id, () => ({ failure }));
      // They were taken off the trip. Dropping them asks who they are again.
      if (failure === "no-traveller") {
        updateTravellers((all) => all.filter((one) => one.id !== travellerId));
      }
    }
    // It may have added something, and it cost something either way.
    checkTrip();
  }

  return {
    isBusy,
    ask: (message: string) => {
      if (isBusy) return;
      const exchange = { id: newUploadId(), message, answer: null, failure: null, done: {} };
      add(exchange);
      void send(exchange, you?.id ?? null, exchanges);
    },
    /** The same message under the same id, so that nothing is added twice. */
    askAgain: (exchange: Exchange, travellerId = you?.id ?? null) => {
      if (isBusy) return;
      update(exchange.id, () => ({ answer: null, failure: null }));
      const before = exchanges.slice(0, exchanges.indexOf(exchange));
      void send(exchange, travellerId, before);
    },
  };
}
