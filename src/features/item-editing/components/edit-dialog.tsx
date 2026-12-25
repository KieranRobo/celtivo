"use client";

import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Notice } from "@/components/ui/notice";
import { useTravellers } from "@/features/travellers/components/traveller-provider";
import { useHoldPage } from "@/features/trip-live/components/live-trip";
import { ItemFields } from "@/features/uploads/components/item-fields";
import { sameWho } from "@/features/trip-items/who";
import { namesHint } from "@/features/trip-items/who-words";
import { WhoPicker } from "@/features/whos-on/components/who-picker";

import { fetchItem, restoreItem, saveItem } from "../api";
import { isChanged, rebase, type Draft } from "../draft";
import type { EditView } from "../schema";
import { sentence } from "../words";
import type { Deleted } from "./change-bar";

const NO_CONNECTION = "That didn't get through. Check your connection and try again.";
const GONE = "This isn't on the trip any more, so there's nothing to change.";

type Loaded = { opened: EditView; draft: Draft };
type Problem = { text: string; canPutBack?: boolean };

/** One item's form, from loading it to saving or deleting it. */
export function EditDialog({
  id,
  onClose,
  onSaved,
  onDelete,
  onClosed,
}: {
  id: string;
  onClose: () => void;
  onSaved: (note: string) => void;
  /** Resolves to why it couldn't be deleted, or null when it was. */
  onDelete: (item: Deleted) => Promise<string | null>;
  /** When focus is about to go back to where it was. */
  onClosed: (event: Event) => void;
}) {
  const { slug, you, update } = useTravellers();
  const [form, setForm] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  // What's typed is only in this page. Nothing may reload it.
  useHoldPage(true);

  useEffect(() => {
    let isCurrent = true;
    fetchItem(slug, id).then(
      (view) => {
        if (!isCurrent) return;
        if (view) setForm({ opened: view, draft: view });
        else setFailure(GONE);
      },
      () => isCurrent && setFailure(NO_CONNECTION),
    );
    return () => {
      isCurrent = false;
    };
  }, [slug, id, attempt]);

  const close = () => (form && isChanged(form.opened, form.draft) ? setIsLeaving(true) : onClose());

  async function run(action: (travellerId: string) => Promise<Problem | null>) {
    setIsBusy(true);
    setProblem(null);
    try {
      setProblem(you ? await action(you.id) : { text: SAY_WHO });
    } catch {
      setProblem({ text: NO_CONNECTION });
    }
    setIsBusy(false);
  }

  /** They were taken off the trip while the form was open. Dropping them asks who they are again. */
  const askAgain = (travellerId: string): Problem => {
    update((all) => all.filter((one) => one.id !== travellerId));
    return { text: SAY_WHO };
  };

  const save = ({ opened, draft }: Loaded) =>
    run(async (travellerId) => {
      const { version, item, kept } = draft;
      const who = sameWho(opened.who.on, draft.who.on)
        ? undefined
        : { on: draft.who.on, version: opened.who.version };
      const result = await saveItem(slug, id, travellerId, { version, item, kept, who });
      switch (result.outcome) {
        case "saved":
          onSaved(
            result.isTextHidden
              ? "Saved. Part of what you typed matches a hidden value, so it shows as [hidden]."
              : "Saved.",
          );
          return null;
        case "check-fields":
          return { text: `Put this right first. ${result.problems.map(sentence).join(" ")}` };
        case "changed": {
          const { latest } = result;
          const { draft: rebased, both, isPrivateReset } = rebase(opened, draft, latest);
          if (!isPrivateReset && !isChanged(latest, rebased)) {
            // Nothing left to save, for instance when our last answer got lost on the way.
            onSaved("Saved.");
            return null;
          }
          setForm({ opened: latest, draft: rebased });
          return { text: changedMeanwhile(both, isPrivateReset) };
        }
        case "deleted":
          return {
            text: "Someone deleted this while you had it open. Put it back to save your changes.",
            canPutBack: true,
          };
        case "no-traveller":
          return askAgain(travellerId);
        case "not-going":
          return {
            text: "Someone you picked has been taken off the trip. Say who it's for again.",
          };
        case "not-found":
          return { text: GONE };
        case "invalid":
          return { text: "Something in the form can't be saved. Shorten any very long text." };
      }
    });

  const putBack = () =>
    run(async (travellerId) => {
      const { outcome } = await restoreItem(slug, id, travellerId);
      if (outcome === "no-traveller") return askAgain(travellerId);
      return {
        text: outcome === "restored" ? "It's back on the trip. Now save your changes." : GONE,
      };
    });

  const remove = (title: string) =>
    run(async (travellerId) =>
      (await onDelete({ id, title })) === null ? null : askAgain(travellerId),
    );

  return (
    <FormDialog
      title="Edit"
      isOpen
      onOpenChange={(isOpen) => !isOpen && close()}
      onCloseAutoFocus={onClosed}
    >
      {form ? (
        <div className="mx-auto flex max-w-[640px] flex-col gap-5">
          {form.opened.issues.length > 0 && (
            <Notice title="Check these. Saving clears the mark on the trip.">
              <ul className="m-0 list-disc pl-5">
                {form.opened.issues.map((issue, index) => (
                  <li key={index}>{sentence(issue)}</li>
                ))}
              </ul>
            </Notice>
          )}
          <ItemFields
            item={form.draft.item}
            hidden={{
              opened: form.opened.kept,
              value: form.draft.kept,
              onChange: (kept) => setForm({ ...form, draft: { ...form.draft, kept } }),
            }}
            onChange={(item) => setForm({ ...form, draft: { ...form.draft, item } })}
          />
          <WhoPicker
            value={form.draft.who.on}
            hint={namesHint(form.opened.who.names)}
            onChange={(on) =>
              setForm({ ...form, draft: { ...form.draft, who: { ...form.draft.who, on } } })
            }
          />
          <Footer>
            {isLeaving ? (
              <>
                <p role="alert" className="m-0 text-[14px] text-neutral-900">
                  You have changes that aren&apos;t saved.
                </p>
                <div className="flex flex-wrap gap-3">
                  <Button size="lg" autoFocus onClick={() => setIsLeaving(false)}>
                    Keep editing
                  </Button>
                  <Button size="lg" variant="secondary" onClick={onClose}>
                    Discard changes
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p role="alert" className="m-0 text-[14px] text-danger-600 empty:hidden">
                  {problem?.text}
                </p>
                <div className="flex flex-wrap gap-3">
                  <Button
                    size="lg"
                    className="flex-1 sm:flex-none sm:px-8"
                    disabled={isBusy}
                    onClick={() => (problem?.canPutBack ? putBack() : save(form))}
                  >
                    {problem?.canPutBack ? "Put it back" : "Save"}
                  </Button>
                  <Button
                    size="lg"
                    variant="secondary"
                    className="text-danger-600 hover:text-danger-600 sm:ml-auto"
                    disabled={isBusy}
                    onClick={() => remove(titleOf(form.opened))}
                  >
                    Delete
                  </Button>
                </div>
              </>
            )}
          </Footer>
        </div>
      ) : failure ? (
        <div className="flex flex-col items-start gap-5 pb-7">
          <p role="alert" className="m-0 text-[15px] text-neutral-800">
            {failure}
          </p>
          {failure === NO_CONNECTION && (
            <Button
              size="lg"
              onClick={() => {
                setFailure(null);
                setAttempt((count) => count + 1);
              }}
            >
              Try again
            </Button>
          )}
        </div>
      ) : (
        <p role="status" className="m-0 pb-7 text-[15px] text-neutral-800">
          Opening…
        </p>
      )}
    </FormDialog>
  );
}

const SAY_WHO = "Say who you are, then save again. Your changes are still here.";

const Footer = ({ children }: { children: ReactNode }) => (
  <div className="sticky bottom-0 -mx-1 flex flex-col gap-3 border-t border-neutral-300 bg-neutral-100 px-1 pt-4 pb-[max(20px,env(safe-area-inset-bottom))]">
    {children}
  </div>
);

function changedMeanwhile(both: string[], isPrivateReset: boolean): string {
  return [
    "Someone else changed this while you had it open, so it isn't saved yet. The form now has their changes, with yours on top.",
    both.length > 0 && `You both changed: ${both.join(", ")}. Yours will replace theirs.`,
    isPrivateReset && "Make your changes to the hidden private details again.",
    "Check it, then save.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** What it's called on the board. */
const titleOf = ({ item }: EditView) =>
  item.category === "flight" ? (item.provider ? `${item.provider} flight` : "Flight") : item.title;
