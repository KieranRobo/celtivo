"use client";

import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

import { Button } from "@/components/ui/button";
import { deleteItem, restoreItem, saveItem } from "@/features/item-editing/api";
import { sentence } from "@/features/item-editing/words";
import { useTravellers } from "@/features/travellers/components/traveller-provider";
import { useCheckTrip } from "@/features/trip-live/use-trip-status";

import { addAnyway, ChatRefused } from "../api";
import { keyOf, useConversation, type Done, type Exchange } from "../conversation";
import type { ChatCard, FieldChange, ItemLine } from "../schema";
import { ItemRow } from "./item-row";

const NO_CONNECTION = "That didn't get through. Check your connection and try again.";
const GONE = "This isn't on the trip any more.";

/** What a button did: how the card ends, or text to show while it stays open. */
type Result = Done | string;

/** Runs a card's button for whoever is asking, and keeps how it went with the conversation. */
function useCard(exchange: Exchange, key: string) {
  const { slug, withTraveller, update } = useTravellers();
  const checkTrip = useCheckTrip(slug);
  const { setDone } = useConversation(slug);
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const outcome = useRef<HTMLParagraphElement>(null);

  const finish = (done: Done) => {
    flushSync(() => setDone(exchange.id, key, done));
    // The button they pressed has gone, so carry on from what it did.
    outcome.current?.focus();
  };

  const run = (action: (slug: string, travellerId: string) => Promise<Result>) =>
    withTraveller(async (you) => {
      if (isBusy) return;
      setIsBusy(true);
      setProblem(null);
      let result: Result;
      try {
        result = await action(slug, you.id);
      } catch (error) {
        if (error instanceof ChatRefused && error.reason === "no-traveller") result = NO_TRAVELLER;
        else result = NO_CONNECTION;
      }
      if (result === NO_TRAVELLER) {
        update((all) => all.filter((one) => one.id !== you.id));
      }
      if (typeof result === "string") setProblem(result);
      else finish(result);
      setIsBusy(false);
      checkTrip();
    });

  return { slug, done: exchange.done[key], problem, isBusy, outcome, finish, run };
}

/** They were taken off the trip. Dropping them asks who they are again. */
const NO_TRAVELLER = "Say who you are, then try again.";

const refusal = (outcome: string) => {
  if (outcome === "no-traveller") return NO_TRAVELLER;
  return outcome === "not-found" ? GONE : NO_CONNECTION;
};

const takeOff = (id: string) => async (slug: string, travellerId: string) => {
  const { outcome } = await deleteItem(slug, id, travellerId);
  return outcome === "deleted" || outcome === "not-found"
    ? { state: "undone" as const, note: "Taken off again." }
    : refusal(outcome);
};

type CardState = ReturnType<typeof useCard>;

function Box({
  label,
  card: { done, problem, outcome },
  children,
  buttons,
  after,
}: {
  label: string;
  card: CardState;
  children: ReactNode;
  /** While there's something to decide. */
  buttons: ReactNode;
  /** What can still be done once it's decided. */
  after?: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className="flex flex-col gap-3 rounded-[20px] border-2 border-ink px-4 py-3.5"
    >
      {children}
      <p role="alert" className="m-0 text-[15px] text-danger-600 empty:hidden">
        {problem}
      </p>
      {done ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p ref={outcome} tabIndex={-1} className="m-0 font-bold">
            {done.note}
          </p>
          {after}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">{buttons}</div>
      )}
    </section>
  );
}

/** Something the message added. It's on the trip already. */
export function Added({ exchange, item }: { exchange: Exchange; item: ItemLine }) {
  const card = useCard(exchange, keyOf("added", item));
  return (
    <Box
      label={`Added: ${item.title}`}
      card={card}
      buttons={
        <>
          <p className="m-0 mr-auto self-center font-bold">Added to the trip.</p>
          <Undo title={`adding ${item.title}`} card={card} action={takeOff(item.id)} />
        </>
      }
    >
      <ItemRow item={item} />
    </Box>
  );
}

const Undo = ({
  title,
  card,
  action,
}: {
  title: string;
  card: CardState;
  action: Parameters<CardState["run"]>[0];
}) => (
  <Button
    variant="ghost"
    disabled={card.isBusy}
    aria-label={`Undo ${title}`}
    onClick={() => card.run(action)}
  >
    Undo
  </Button>
);

/** A change that waits for a tap. */
export function Card({
  exchange,
  card,
  index,
}: {
  exchange: Exchange;
  card: ChatCard;
  index: number;
}) {
  switch (card.type) {
    case "edit":
      return <EditCard exchange={exchange} card={card} />;
    case "remove":
      return <RemoveCard exchange={exchange} card={card} />;
    case "duplicate":
      return <DuplicateCard exchange={exchange} card={card} index={index} />;
  }
}

type CardProps<T extends ChatCard["type"]> = {
  exchange: Exchange;
  card: Extract<ChatCard, { type: T }>;
};

const leave = (note: string): Done => ({ state: "left", note });

function EditCard({ exchange, card: { item, edit, changes } }: CardProps<"edit">) {
  const card = useCard(exchange, keyOf("edit", item));
  const save = () =>
    card.run(async (slug, travellerId) => {
      const result = await saveItem(slug, item.id, travellerId, edit);
      switch (result.outcome) {
        case "saved":
          return {
            state: "done",
            note: result.isTextHidden
              ? "Changed. Part of it matches a hidden value, so it shows as [hidden]."
              : "Changed.",
          };
        case "changed":
          return {
            state: "failed",
            note: "Someone changed this in the meantime, so I left it as it is. Ask me again.",
          };
        case "check-fields":
          return `That can't be saved. ${result.problems.map(sentence).join(" ")}`;
        case "deleted":
          return { state: "failed", note: GONE };
        case "not-going":
          return { state: "failed", note: "Someone in that isn't going any more. Ask me again." };
        default:
          return refusal(result.outcome);
      }
    });
  return (
    <Box
      label={`Change ${item.title}?`}
      card={card}
      buttons={
        <>
          <Button disabled={card.isBusy} onClick={save}>
            Change it
          </Button>
          <Button
            variant="secondary"
            disabled={card.isBusy}
            onClick={() => card.finish(leave("Left as it is."))}
          >
            Leave it
          </Button>
        </>
      }
    >
      <ItemRow item={item} />
      <dl className="m-0 flex flex-col gap-2 rounded-2xl bg-neutral-200 px-3.5 py-2.5 text-[15px] leading-[1.35]">
        {changes.map((change, index) => (
          <Change key={index} change={change} />
        ))}
      </dl>
    </Box>
  );
}

const Change = ({ change: { name, from, to } }: { change: FieldChange }) => (
  <div>
    <dt className="font-bold">{name.charAt(0).toUpperCase() + name.slice(1)}</dt>
    <dd className="m-0">
      {from && (
        <>
          <span className="sr-only">From </span>
          <s>{from}</s>
          <span className="sr-only"> to</span>{" "}
        </>
      )}
      {to ? <strong>{to}</strong> : <em>nothing</em>}
    </dd>
  </div>
);

function RemoveCard({ exchange, card: { item } }: CardProps<"remove">) {
  const card = useCard(exchange, keyOf("remove", item));
  const remove = () =>
    card.run(async (slug, travellerId) => {
      const { outcome } = await deleteItem(slug, item.id, travellerId);
      return outcome === "deleted" ? { state: "done", note: "Removed." } : refusal(outcome);
    });
  return (
    <Box
      label={`Remove ${item.title}?`}
      card={card}
      buttons={
        <>
          <Button disabled={card.isBusy} onClick={remove}>
            Remove it
          </Button>
          <Button
            variant="secondary"
            disabled={card.isBusy}
            onClick={() => card.finish(leave("Kept on the trip."))}
          >
            Keep it
          </Button>
        </>
      }
      after={
        card.done?.state === "done" && (
          <Undo
            title={`removing ${item.title}`}
            card={card}
            action={async (slug, travellerId) => {
              const { outcome } = await restoreItem(slug, item.id, travellerId);
              return outcome === "restored"
                ? { state: "undone", note: "Put back on the trip." }
                : refusal(outcome);
            }}
          />
        )
      }
    >
      <ItemRow item={item} />
    </Box>
  );
}

function DuplicateCard({
  exchange,
  card: { item, review, who, matches },
  index,
}: CardProps<"duplicate"> & { index: number }) {
  const card = useCard(exchange, keyOf("duplicate", item));
  const { setCard } = useConversation(card.slug);
  const add = () =>
    card.run(async (slug, travellerId) => {
      const result = await addAnyway(slug, {
        travellerId,
        chatId: exchange.id,
        itemId: item.id,
        item: review,
        who,
        notSameAs: matches.map(({ id }) => id),
      });
      if (result.outcome === "added") return { state: "done", note: "Added to the trip." };
      setCard(exchange.id, index, {
        type: "duplicate",
        item,
        review,
        who,
        matches: result.matches,
      });
      return "Something else like it is on the trip now. Have another look.";
    });
  return (
    <Box
      label={`Add ${item.title} as well?`}
      card={card}
      buttons={
        <>
          <Button disabled={card.isBusy} onClick={add}>
            Add it as well
          </Button>
          <Button
            variant="secondary"
            disabled={card.isBusy}
            onClick={() => card.finish(leave("Not added."))}
          >
            Leave it
          </Button>
        </>
      }
      after={
        card.done?.state === "done" && (
          <Undo title={`adding ${item.title}`} card={card} action={takeOff(item.id)} />
        )
      }
    >
      <ItemRow item={item} />
      <div className="flex flex-col gap-2 rounded-2xl bg-neutral-200 px-3.5 py-2.5">
        <p className="m-0 text-[15px] font-bold">Is this the same as what you have already?</p>
        {matches.map((match) => (
          <ItemRow key={match.id} item={match} />
        ))}
      </div>
    </Box>
  );
}
