"use client";

import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { useTravellers } from "@/features/travellers/components/traveller-provider";
import { useHoldPage } from "@/features/trip-live/components/live-trip";
import { useCheckTrip } from "@/features/trip-live/use-trip-status";

import type { UploadDraft } from "../api";
import { messageFor } from "../messages";
import { onAddRequest } from "../add-request";
import { useUploads, type PageUpload } from "../use-uploads";
import { ComposeForm } from "./compose-form";
import { ReviewForm, toReviewDraft, type ReviewDraft } from "./review-form";

/** Adds plans from screenshots or pasted text, and lists this browser's uploads still to check. */
export function AddSomething({ slug }: { slug: string }) {
  const checkTrip = useCheckTrip(slug);
  const { withTraveller, update } = useTravellers();
  const { uploads, send, discard, forget } = useUploads(slug, {
    // Reading costs money whether or not it's confirmed, so bring the trip's AI cost up to date.
    onRead: checkTrip,
    // They were taken off the list. The unsent upload holds the page, so drop them here to ask again.
    onUnknownTraveller: (id) => update((all) => all.filter((one) => one.id !== id)),
  });
  const [isOpen, setIsOpen] = useState(false);
  const [kind, setKind] = useState<UploadDraft["type"]>("images");
  /** The upload the dialog shows, or null to add a new one. */
  const [shownId, setShownId] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Record<string, ReviewDraft>>({});
  const [added, setAdded] = useState<string | null>(null);

  // What's typed, and an upload not yet read, are only in this page. Nothing may reload it.
  const isUnfinished = uploads.some(({ id, state }) => state.type !== "saved" || id in reviews);
  const { isWaiting } = useHoldPage(isOpen || isUnfinished);

  const shown = uploads.find((upload) => upload.id === shownId);
  const open = (id: string | null) => {
    setShownId(id);
    setAdded(null);
    setIsOpen(true);
  };

  const add = (kind: UploadDraft["type"]) =>
    withTraveller(() => {
      setKind(kind);
      open(null);
    });
  // An empty trip offers each kind by name, outside this component.
  useEffect(() => onAddRequest(add));

  const review = shown?.state.type === "saved" && shown.state.upload;
  const isReview = review && review.status === "ready";
  const message = shown && messageFor(shown);
  const title = isReview
    ? "Is this right?"
    : message
      ? message.title
      : shown
        ? "Reading it…"
        : "Add something";

  return (
    // No box of its own: the button sits in the trip's header, and the rest wraps onto a line below.
    <div className="contents">
      <button
        type="button"
        data-live="add"
        aria-label="Add something"
        onClick={() => add("images")}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-0 bg-trip-other px-4 text-[16px] font-bold text-ink hover:opacity-90 focus-visible:outline-neutral-100"
      >
        <PlusIcon size={18} weight="bold" /> Add
      </button>
      <p role="status" className={added ? "order-last m-0 basis-full text-[15px]" : "sr-only"}>
        {added}
      </p>

      {uploads.length > 0 && (
        <section aria-label="Your uploads" className="order-last basis-full">
          <ul className="m-0 list-none overflow-hidden rounded-3xl bg-neutral-100 p-0 text-ink">
            {uploads.map((upload) => (
              <li
                key={upload.id}
                className="flex items-center justify-between gap-3 border-b border-neutral-300 px-5 py-2.5 last:border-b-0"
              >
                <span className="min-w-0 text-[16px] font-bold">{summaryOf(upload)}</span>
                <Button variant="primary" className="shrink-0" onClick={() => open(upload.id)}>
                  {upload.state.type === "saved" && upload.state.upload.status === "ready"
                    ? "Check it"
                    : "Open"}
                </Button>
              </li>
            ))}
          </ul>
          <p className="m-0 mt-1.5 px-3 text-[14px] text-neutral-100">
            {isWaiting
              ? "The trip has changed. Finish with these to see the latest."
              : "Only you can see these."}
          </p>
        </section>
      )}

      <Dialog.Root open={isOpen} onOpenChange={setIsOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-[color-mix(in_srgb,var(--color-neutral-900)_55%,transparent)]" />
          <Dialog.Content
            aria-describedby={undefined}
            // A stray tap beside a long form shouldn't close it.
            onInteractOutside={(event) => event.preventDefault()}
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
              {!shown ? (
                <ComposeForm
                  startWith={kind}
                  onSend={(draft) => withTraveller((you) => setShownId(send(draft, you.id)))}
                />
              ) : isReview ? (
                <ReviewForm
                  key={shown.id}
                  slug={slug}
                  upload={review}
                  original={shown.draft}
                  draft={reviews[shown.id] ?? toReviewDraft(review)}
                  onChange={(draft) => setReviews((all) => ({ ...all, [shown.id]: draft }))}
                  onAdded={(count) => {
                    setIsOpen(false);
                    setAdded(`Added ${count} ${count === 1 ? "item" : "items"} to the trip.`);
                    forget(shown.id);
                    checkTrip();
                  }}
                  onDiscard={async () => {
                    await discard(shown);
                    setIsOpen(false);
                  }}
                />
              ) : message ? (
                <Outcome
                  key={shown.id}
                  body={message.body}
                  onRetry={
                    message.canRetry && shown.draft
                      ? () => {
                          const { draft } = shown;
                          if (!draft) return;
                          withTraveller((you) => {
                            setShownId(send(draft, you.id));
                            // Failing to tidy up the old one only leaves it listed.
                            discard(shown).catch(() => {});
                          });
                        }
                      : undefined
                  }
                  onStartAgain={() => {
                    setShownId(null);
                    discard(shown).catch(() => {});
                  }}
                />
              ) : (
                <Working key={shown.id} />
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

function summaryOf(upload: PageUpload): string {
  const { state } = upload;
  if (state.type === "working") return "Reading your upload…";
  if (state.type === "saved" && state.upload.status === "ready") {
    const count = state.upload.entries.length;
    return `${count} ${count === 1 ? "item" : "items"} waiting for you to check`;
  }
  return messageFor(upload)?.title ?? "";
}

function Outcome({
  body,
  onRetry,
  onStartAgain,
}: {
  body: string;
  onRetry?: () => void;
  onStartAgain: () => void;
}) {
  return (
    <div className="flex flex-col gap-5 pt-2 pb-7">
      <p role="alert" className="m-0 max-w-[56ch] text-[17px]">
        {body}
      </p>
      <div className="flex flex-wrap gap-3">
        {onRetry && (
          <Button size="lg" onClick={onRetry}>
            Try again
          </Button>
        )}
        <Button size="lg" variant={onRetry ? "secondary" : "primary"} onClick={onStartAgain}>
          {onRetry ? "Add something else" : "Start again"}
        </Button>
      </div>
    </div>
  );
}

const STILL_WORKING_MS = 12_000;

function Working() {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), STILL_WORKING_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="flex flex-col gap-4 pt-2 pb-7">
      <div aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200">
        <div className="h-full w-full animate-pulse bg-trip-stay" />
      </div>
      <p role="status" className="m-0 max-w-[56ch] text-[17px]">
        {isSlow
          ? "Still working. This can take a minute or so. Once it's sent you can close this page: the result will be here when you come back on this device."
          : "This usually takes a few seconds."}
      </p>
    </div>
  );
}
