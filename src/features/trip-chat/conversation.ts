"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import {
  HISTORY_LENGTH,
  type ChatAnswer,
  type ChatCard,
  type ChatRefusal,
  type Earlier,
  type ItemLine,
} from "./schema";

// The conversation, which only this tab has. It's kept in sessionStorage because the page can be reloaded
// under the reader when the app is deployed, and gone once the tab is closed.

/** What came of a card or an added item. `note` says so in words. */
export type Done = { state: "done" | "left" | "undone" | "failed"; note: string };

/** Someone's message, with its answer once there is one. */
export type Exchange = {
  id: string;
  message: string;
  answer: ChatAnswer | null;
  /** Why there's no answer. Without either, it's still on its way. */
  failure: ChatRefusal | "connection" | null;
  /** By the key of the added item or card: see `keyOf`. */
  done: Record<string, Done>;
};

export type Conversation = { isOpen: boolean; draft: string; exchanges: Exchange[] };

const EMPTY: Conversation = { isOpen: false, draft: "", exchanges: [] };
/** Old ones are dropped, as storage is small. */
const MAX_KEPT = 40;

type State = {
  trips: Record<string, Conversation>;
  change: (slug: string, change: (now: Conversation) => Partial<Conversation>) => void;
};

const useStore = create<State>()(
  persist(
    (set) => ({
      trips: {},
      change: (slug, change) =>
        set(({ trips }) => {
          const now = trips[slug] ?? EMPTY;
          const next = { ...now, ...change(now) };
          return {
            trips: { ...trips, [slug]: { ...next, exchanges: next.exchanges.slice(-MAX_KEPT) } },
          };
        }),
    }),
    {
      name: "celtivo-trip-chat",
      version: 1,
      storage: createJSONStorage(() => sessionStorage),
      partialize: ({ trips }) => ({ trips }),
      // Nothing is waiting for an answer after a reload. Trying again is safe: the id stays the same.
      merge: (saved, state) => ({ ...state, trips: interrupted(saved) }),
      // After mount, so that the server's page and the first one here match.
      skipHydration: true,
    },
  ),
);

function interrupted(saved: unknown): State["trips"] {
  const { trips = {} } = (saved ?? {}) as Partial<State>;
  return Object.fromEntries(
    Object.entries(trips).map(([slug, one]) => [
      slug,
      {
        ...one,
        exchanges: one.exchanges.map((exchange) =>
          exchange.answer || exchange.failure
            ? exchange
            : { ...exchange, failure: "connection" as const },
        ),
      },
    ]),
  );
}

let isRestored = false;

/** Brings back what this tab had before a reload. Only once: a message may be on its way after that. */
export function restoreConversations() {
  if (isRestored) return;
  isRestored = true;
  void useStore.persist.rehydrate();
}

export function useConversation(slug: string) {
  const conversation = useStore(({ trips }) => trips[slug]) ?? EMPTY;
  const change = useStore((state) => state.change);
  const update = (id: string, change_: (exchange: Exchange) => Partial<Exchange>) =>
    change(slug, ({ exchanges }) => ({
      exchanges: exchanges.map((one) => (one.id === id ? { ...one, ...change_(one) } : one)),
    }));
  return {
    ...conversation,
    change: (next: Partial<Conversation>) => change(slug, () => next),
    add: (exchange: Exchange) =>
      change(slug, ({ exchanges }) => ({ exchanges: [...exchanges, exchange] })),
    update,
    setDone: (id: string, key: string, done: Done) =>
      update(id, (exchange) => ({ done: { ...exchange.done, [key]: done } })),
    setCard: (id: string, index: number, card: ChatCard) =>
      update(id, ({ answer }) => ({
        answer: answer && {
          ...answer,
          cards: answer.cards.map((one, at) => (at === index ? card : one)),
        },
      })),
  };
}

/** One item can be on two cards of an answer only if they do different things. */
export const keyOf = (type: "added" | ChatCard["type"], item: ItemLine) => `${type}:${item.id}`;

/** What goes with a new message, so that "actually make it the 3rd" makes sense. */
export function historyOf(exchanges: Exchange[]): Earlier[] {
  return exchanges
    .flatMap(({ message, answer, done }): Earlier[] => {
      if (!answer) return [];
      return [
        { from: "you", text: message, did: "" },
        { from: "chat", text: answer.reply.slice(0, 8_000), did: whatHappened(answer, done) },
      ];
    })
    .slice(-HISTORY_LENGTH);
}

const VERB = { edit: "edit", remove: "remove", duplicate: "add" };

/** "Added: Skiing, Thu 31 Dec to Mon 4 Jan. Offered, not tapped yet: remove Dinner" */
function whatHappened({ added, cards, problems }: ChatAnswer, done: Exchange["done"]): string {
  const name = ({ title, lines }: ItemLine) => [title, lines[0]].filter(Boolean).join(", ");
  return [
    ...added.map((item) =>
      done[keyOf("added", item)]?.state === "undone"
        ? `Added, then undone: ${name(item)}`
        : `Added: ${name(item)}`,
    ),
    ...cards.map((card) => {
      const state = done[keyOf(card.type, card.item)]?.state;
      const what = `${VERB[card.type]} ${name(card.item)}`;
      if (state === "done") return `Done: ${what}`;
      return `${state === "left" || state === "undone" ? "Turned down" : "Offered, not tapped yet"}: ${what}`;
    }),
    ...problems,
  ]
    .join(". ")
    .slice(0, 4_000);
}
