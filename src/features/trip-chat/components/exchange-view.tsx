"use client";

import { Button } from "@/components/ui/button";
import { useTravellers } from "@/features/travellers/components/traveller-provider";

import { keyOf, type Exchange } from "../conversation";
import { FAILURES } from "../messages";
import { Added, Card } from "./cards";
import { ItemRow } from "./item-row";

/** One message and what came of it. */
export function ExchangeView({
  exchange,
  isLatest,
  onAskAgain,
}: {
  exchange: Exchange;
  isLatest: boolean;
  onAskAgain: (travellerId?: string) => void;
}) {
  const { withTraveller } = useTravellers();
  const { message, answer, failure } = exchange;
  return (
    <div className="flex flex-col gap-2.5 text-[16px] leading-[1.4]">
      <p className="m-0 max-w-[85%] self-end rounded-[20px] rounded-br-md bg-ink-raised px-4 py-2.5 whitespace-pre-wrap text-neutral-100">
        <span className="sr-only">You: </span>
        {message}
      </p>

      {!answer && !failure && <p className="m-0 font-bold motion-safe:animate-pulse">Thinking…</p>}

      {failure && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="m-0 text-danger-600">{FAILURES[failure].text}</p>
          {FAILURES[failure].canRetry && isLatest && (
            <Button variant="secondary" onClick={() => onAskAgain()}>
              Try again
            </Button>
          )}
        </div>
      )}

      {answer?.needsName && (
        <div className="flex flex-col items-start gap-2">
          <p className="m-0">
            You can ask anything, but only someone on the trip can change it. Say who you are and
            I&apos;ll carry on.
          </p>
          {isLatest && (
            <Button onClick={() => withTraveller((you) => onAskAgain(you.id))}>
              Say who you are
            </Button>
          )}
        </div>
      )}

      {/* Claude's words, shown as plain text whatever is in them. */}
      {answer?.reply && <p className="m-0 whitespace-pre-wrap">{answer.reply}</p>}

      {answer && answer.uses.length > 0 && (
        <ul aria-label="From the trip" className="m-0 flex list-none flex-col gap-2 p-0">
          {answer.uses.map((item) => (
            <li key={item.id}>
              <ItemRow item={item} />
            </li>
          ))}
        </ul>
      )}

      {answer?.added.map((item) => (
        <Added key={keyOf("added", item)} exchange={exchange} item={item} />
      ))}
      {answer?.cards.map((card, index) => (
        <Card key={keyOf(card.type, card.item)} exchange={exchange} card={card} index={index} />
      ))}
      {answer?.problems.map((problem) => (
        <p key={problem} className="m-0">
          {problem}
        </p>
      ))}
    </div>
  );
}
