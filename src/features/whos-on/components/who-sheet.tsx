"use client";

import { Dialog } from "radix-ui";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { addTraveller, errorMessage } from "@/features/travellers/api";
import { useTravellers } from "@/features/travellers/components/traveller-provider";
import { MAX_NAME_LENGTH, nameKey } from "@/features/travellers/schema";
import {
  isOn,
  isUnsaid,
  sameWho,
  SOMEONE_ELSE,
  tidyWho,
  toggleWho,
  travellersNamed,
  whoTogether,
  type BookingName,
  type ItemWho,
  type WhoIsOn,
} from "@/features/trip-items/who";
import { inSentence, namesHint, whoLabel } from "@/features/trip-items/who-words";
import { useHoldPage } from "@/features/trip-live/components/live-trip";

import { saveWho } from "../api";
import type { WhoUndo } from "../schema";
import { ChoiceButton } from "./choice-button";
import type { WhoTarget } from "./who-button";

type Booking = { id: string; who: ItemWho };

/** "Who's on this?": ticks for everyone going, after any names on the booking that we can't place. */
export function WhoSheet({
  target,
  onClose,
  onSaved,
}: {
  target: WhoTarget;
  onClose: () => void;
  /** `says` is what it now says, in a sentence. */
  onSaved: (says: string, undo: WhoUndo) => void;
}) {
  const { slug, travellers, you, update } = useTravellers();
  const [bookings, setBookings] = useState<Booking[]>(target.bookings);
  const [on, setOn] = useState<WhoIsOn>(() => startsWith(target.bookings, travellers));
  /** Whose each name is, by name, as far as it's been said here. */
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [reopened, setReopened] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  // What's ticked is only in this page.
  useHoldPage(true);

  const names = uniqueNames(bookings);
  const isAsked = ({ name, is }: BookingName) =>
    reopened.includes(name) || (is === null && !name.includes("[hidden]"));
  // When it names as many people as are going, it's everyone, whatever they call themselves.
  const isWholeGroup = bookings.some(({ who }) => who.on === "everyone" && !who.isChosen);
  const asked = names.filter(
    (one) => isAsked(one) && (!isWholeGroup || reopened.includes(one.name)),
  );
  const remembered = names.filter((one) => one.isRemembered && !isAsked(one));
  const nameOf = (id: string | null) =>
    travellers.find((one) => one.id === id)?.name ?? "someone who isn't on the list";

  /** Says whose a name is, and ticks them. */
  function answer(name: string, is: string, everyone = travellers) {
    const before = answers[name];
    setAnswers((all) => ({ ...all, [name]: is }));
    if (on === "everyone") return;
    const others = on.filter((id) => id !== before);
    setOn(tidyWho(is === SOMEONE_ELSE ? others : [...others, is], everyone));
  }

  async function run(action: () => Promise<string | null>) {
    setIsBusy(true);
    setProblem(null);
    try {
      setProblem(await action());
    } catch (error) {
      setProblem(errorMessage(error as Error));
    }
    setIsBusy(false);
  }

  const addToTrip = (name: string) =>
    run(async () => {
      const [first] = name.split(" ");
      const isTaken = travellers.some((one) => nameKey(one.name) === nameKey(first));
      const added = await addTraveller(slug, (isTaken ? name : first).slice(0, MAX_NAME_LENGTH));
      update((all) => [...all.filter((one) => one.id !== added.id), added]);
      answer(name, added.id, [...travellers, added]);
      return null;
    });

  const save = () =>
    run(async () => {
      if (!you) return SAY_WHO;
      const said = names.flatMap(({ name, is }) => {
        const answered = answers[name];
        return answered && answered !== is ? [{ name, is: answered }] : [];
      });
      const isNothingSaid =
        isUnsaid(on) && said.length === 0 && bookings.every(({ who }) => isUnsaid(who.on));
      if (isNothingSaid) {
        onClose();
        return null;
      }
      const result = await saveWho(slug, you.id, {
        bookings: bookings.map(({ id, who }) => ({ id, version: who.version })),
        on,
        names: said,
      });
      switch (result.outcome) {
        case "saved": {
          const label = whoLabel(on, travellers, you.id);
          onSaved(
            label
              ? `${target.title} is for ${inSentence(label)}.`
              : `Nobody is down for ${target.title} now.`,
            result.undo,
          );
          return null;
        }
        case "changed":
          setBookings(result.latest);
          setOn(startsWith(result.latest, travellers));
          return "Someone else has just changed this. It now shows what they chose.";
        case "not-going":
          return "Someone here has been taken off the trip. Close this and try again.";
        case "no-traveller":
          // They were taken off the trip. Dropping them asks who they are again.
          update((all) => all.filter((one) => one.id !== you.id));
          return SAY_WHO;
        case "not-found":
          return "This isn't on the trip any more.";
        case "invalid":
          throw new Error(result.outcome);
      }
    });

  const rows = [
    ...travellers.filter((one) => one.id === you?.id),
    ...travellers.filter((one) => one.id !== you?.id),
  ];
  return (
    <Dialog.Root open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[color-mix(in_srgb,var(--color-neutral-900)_55%,transparent)]" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] flex-col rounded-t-[30px] bg-neutral-100 text-ink sm:inset-x-4 sm:top-1/2 sm:bottom-auto sm:max-w-[440px] sm:-translate-y-1/2 sm:rounded-[30px] sm:shadow-card-lg">
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-6 pt-6 pb-4 [overflow-wrap:anywhere]">
            <div>
              <Dialog.Title className="m-0 text-[36px] leading-none tracking-[-0.03em]">
                Who&apos;s on this?
              </Dialog.Title>
              <Dialog.Description className="m-0 mt-2 text-[16px] leading-[1.4] font-medium">
                {target.title}, {target.when}
                {names.length > 0 && <span className="block">{namesHint(names)}</span>}
              </Dialog.Description>
            </div>

            {asked.map(({ name }) => {
              const others = names.filter((one) => one.name !== name);
              const taken = travellersNamed(others);
              return (
                <NameQuestion
                  key={name}
                  name={name}
                  options={rows.filter(({ id }) => !taken.includes(id))}
                  youId={you?.id}
                  answer={answers[name]}
                  isBusy={isBusy}
                  onAnswer={(is) => answer(name, is)}
                  onAdd={() => addToTrip(name)}
                />
              );
            })}

            <div role="group" aria-label="Who's on this?" className="flex flex-col gap-2">
              <Row
                name="Everyone"
                note="and anyone who joins"
                isOn={on === "everyone"}
                onClick={() => setOn(toggleWho(on, "everyone", travellers))}
              />
              {rows.map(({ id, name }) => (
                <Row
                  key={id}
                  name={name}
                  note={id === you?.id ? "you" : undefined}
                  isOn={isOn(on, id)}
                  onClick={() => setOn(toggleWho(on, id, travellers))}
                />
              ))}
            </div>

            {remembered.map(({ name, is }) => (
              <p key={name} className="m-0 text-[15px] leading-[1.4]">
                {name} on the booking is {nameOf(is)}.{" "}
                <button
                  type="button"
                  aria-label={`Change who ${name} is`}
                  onClick={() => setReopened((all) => [...all, name])}
                  className="min-h-11 cursor-pointer border-0 bg-transparent p-0 font-bold text-ink underline underline-offset-3"
                >
                  Change
                </button>
              </p>
            ))}
          </div>
          <div className="flex flex-col gap-2 border-t border-neutral-300 px-6 pt-4 pb-[max(20px,env(safe-area-inset-bottom))]">
            <p role="alert" className="m-0 text-[15px] text-danger-600 empty:hidden">
              {problem}
            </p>
            <Button size="lg" className="rounded-full" disabled={isBusy} onClick={save}>
              Done
            </Button>
            <Dialog.Close asChild>
              <Button variant="ghost" className="self-center px-4">
                Cancel
              </Button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const SAY_WHO = "Say who you are, then try again.";

/** What's ticked to begin with: who it's for, or while that isn't said, those we recognise. */
function startsWith(bookings: Booking[], travellers: { id: string; name: string }[]): WhoIsOn {
  const on = whoTogether(
    bookings.map(({ who }) => who),
    travellers,
  );
  if (!isUnsaid(on)) return on;
  const known = bookings.flatMap(({ who }) =>
    isUnsaid(who.on) ? travellersNamed(who.names) : who.on,
  );
  const isEmptied = bookings.every(({ who }) => who.isChosen);
  return isEmptied || sameWho(known, []) ? [] : tidyWho(known, travellers);
}

const uniqueNames = (bookings: Booking[]): BookingName[] => {
  const all = bookings.flatMap(({ who }) => who.names);
  return all.filter(({ name }, index) => all.findIndex((one) => one.name === name) === index);
};

function Row({
  name,
  note,
  isOn,
  onClick,
}: {
  name: string;
  note?: string;
  isOn: boolean;
  onClick: () => void;
}) {
  return (
    <ChoiceButton
      isOn={isOn}
      onClick={onClick}
      className="flex min-h-13 items-center justify-between gap-3 text-left text-[19px]"
    >
      <span className="min-w-0">{name}</span>
      {note && <span className="text-[15px] font-medium">{note}</span>}
    </ChoiceButton>
  );
}

/** "Who's James?", asked once for each trip. */
function NameQuestion({
  name,
  options,
  youId,
  answer,
  isBusy,
  onAnswer,
  onAdd,
}: {
  name: string;
  options: { id: string; name: string }[];
  youId?: string;
  answer?: string;
  isBusy: boolean;
  onAnswer: (is: string) => void;
  onAdd: () => void;
}) {
  const [first] = name.split(" ");
  return (
    <section aria-label={`Who's ${name}?`} className="rounded-2xl bg-neutral-200 p-4">
      <h3 className="m-0 text-[20px]">Who&apos;s {name}?</h3>
      <p className="m-0 mt-1 mb-3 text-[15px] leading-[1.4]">
        {answer
          ? "We'll remember this for the whole trip."
          : "They're on the booking, but we don't know them by that name."}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((one) => (
          <ChoiceButton key={one.id} isOn={answer === one.id} onClick={() => onAnswer(one.id)}>
            {one.id === youId ? "Me" : one.name}
          </ChoiceButton>
        ))}
        <ChoiceButton isOn={answer === SOMEONE_ELSE} onClick={() => onAnswer(SOMEONE_ELSE)}>
          Someone not on the list
        </ChoiceButton>
        {!answer && (
          <ChoiceButton isOn={false} disabled={isBusy} onClick={onAdd}>
            Add {first} to the trip
          </ChoiceButton>
        )}
      </div>
    </section>
  );
}
