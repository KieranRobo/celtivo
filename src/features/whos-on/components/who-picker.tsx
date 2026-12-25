"use client";

import { useId, useState } from "react";

import { useTravellers } from "@/features/travellers/components/traveller-provider";
import { isOn, isUnsaid, sameWho, toggleWho, type WhoIsOn } from "@/features/trip-items/who";

import { ChoiceButton } from "./choice-button";

/** "Who's it for?" in a form. It can be left without an answer, and said later on the board. */
export function WhoPicker({
  value,
  hint,
  onChange,
}: {
  value: WhoIsOn;
  /** What the booking says. */
  hint: string;
  onChange: (on: WhoIsOn) => void;
}) {
  const id = useId();
  const { travellers, you } = useTravellers();
  const isJustYou = Boolean(you) && sameWho(value, [you!.id]);
  const isEveryone = value === "everyone";
  const [isChoosing, setIsChoosing] = useState(!isUnsaid(value) && !isJustYou && !isEveryone);
  // On your own, there's nobody else it could be for.
  if (travellers.length < 2) return null;

  const pick = (on: WhoIsOn) => {
    setIsChoosing(false);
    // A second tap takes the answer back.
    onChange(sameWho(value, on) ? [] : on);
  };
  const people = [
    ...travellers.filter((one) => one.id === you?.id),
    ...travellers.filter((one) => one.id !== you?.id),
  ];
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-3">
      <div>
        <p id={id} className="m-0 text-[22px] leading-[1.05] font-extrabold tracking-[-0.02em]">
          Who&apos;s it for?
        </p>
        <p className="m-0 mt-1 text-[16px] break-words">{hint}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {you && (
          <ChoiceButton
            isOn={isJustYou && !isChoosing}
            className="flex-auto"
            onClick={() => pick([you.id])}
          >
            Just me
          </ChoiceButton>
        )}
        <ChoiceButton
          isOn={isEveryone && !isChoosing}
          className="flex-auto"
          onClick={() => pick("everyone")}
        >
          Everyone
        </ChoiceButton>
        <ChoiceButton isOn={isChoosing} className="flex-auto" onClick={() => setIsChoosing(true)}>
          Choose
        </ChoiceButton>
      </div>
      {isChoosing && (
        <div role="group" aria-label="People" className="flex flex-wrap gap-2">
          {people.map((one) => (
            <ChoiceButton
              key={one.id}
              isOn={isOn(value, one.id)}
              onClick={() => onChange(toggleWho(value, one.id, travellers))}
            >
              {one.id === you?.id ? "You" : one.name}
            </ChoiceButton>
          ))}
        </div>
      )}
      <p className="m-0 text-[15px] text-neutral-700">
        {isEveryone
          ? "It's on everyone's board, and on the board of anyone who joins later."
          : isUnsaid(value)
            ? "You can leave this and say later."
            : "It leads their boards. Everyone else sees it smaller."}
      </p>
    </div>
  );
}
