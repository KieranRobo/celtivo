"use client";

import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import type { ReviewItem } from "@/features/extraction/items/schema";
import { useTravellers } from "@/features/travellers/components/traveller-provider";
import type { TripItemMatch } from "@/features/trip-items/schema";
import { sameWho, whoOf, type KnownNames } from "@/features/trip-items/who";
import { namesHint } from "@/features/trip-items/who-words";
import { WhoPicker } from "@/features/whos-on/components/who-picker";
import type { WhoAnswer } from "@/features/whos-on/schema";

import { confirmUpload, type UploadDraft } from "../api";
import type { PendingUpload, ReviewEntry } from "../schema";
import { ItemFields } from "./item-fields";
import { OriginalImages } from "./preview-images";

/** `isAdding` is null until the uploader says whether a likely duplicate is the same thing. */
export type ReviewDraft = (ReviewEntry & {
  isAdding: boolean | null;
  isEditing: boolean;
  /** Who they said it's for. Null until they touch it, when the names on the booking decide. */
  who: WhoAnswer;
})[];

export const toReviewDraft = (upload: PendingUpload): ReviewDraft =>
  upload.entries.map((entry) => ({
    ...entry,
    isAdding: entry.matches.length > 0 ? null : true,
    isEditing: entry.issues.length > 0,
    who: null,
  }));

/** "Is this right?": what was read, beside the original, for the uploader to check and confirm. */
export function ReviewForm({
  slug,
  upload,
  original,
  draft,
  known,
  onChange,
  onAdded,
  onDiscard,
}: {
  slug: string;
  upload: PendingUpload;
  original?: UploadDraft;
  /** Held by the parent, so closing the dialog doesn't lose any edits. */
  draft: ReviewDraft;
  /** Whose the names on this trip's bookings are. */
  known: KnownNames;
  onChange: (draft: ReviewDraft) => void;
  onAdded: (count: number) => void;
  onDiscard: () => Promise<void>;
}) {
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const set = (changed: number, changes: Partial<ReviewDraft[number]>) =>
    onChange(draft.map((entry, index) => (index === changed ? { ...entry, ...changes } : entry)));
  const isUndecided = draft.some((entry) => entry.isAdding === null);
  const adding = draft.flatMap((entry, index) => (entry.isAdding ? [{ entry, index }] : []));

  async function run(action: () => Promise<string | null>) {
    setIsBusy(true);
    setProblem(null);
    try {
      setProblem(await action());
    } catch {
      setProblem("That didn't get through. Check your connection and try again.");
    }
    setIsBusy(false);
  }

  const discard = () =>
    run(async () => {
      await onDiscard();
      return null;
    });

  const confirm = () =>
    run(async () => {
      const result = await confirmUpload(
        slug,
        upload.id,
        adding.map(({ entry }) => entry),
      );
      // Answers are about the entries we sent, so put them back in their places.
      const place = (index: number) => adding.findIndex((sent) => sent.index === index);
      switch (result.outcome) {
        case "confirmed":
          onAdded(adding.length);
          return null;
        case "gone":
          return "This upload is no longer waiting. It was discarded, or left for over 7 days.";
        case "check-fields":
          onChange(
            draft.map((entry, index) => {
              const found = result.problems.find((problem) => problem.index === place(index));
              return found ? { ...entry, issues: found.messages, isEditing: true } : entry;
            }),
          );
          return "Some details need putting right first. They're marked above.";
        case "duplicates":
          onChange(
            draft.map((entry, index) => {
              const matches = result.matches[place(index)] ?? [];
              const isNew = matches.some(
                (match) => !entry.matches.some(({ id }) => id === match.id),
              );
              return isNew ? { ...entry, matches, isAdding: null } : entry;
            }),
          );
          return "Something like this is on the trip already. Say above whether it's the same.";
      }
    });

  const images = original?.type === "images" ? original.images : [];
  const notes = [
    ...upload.uncertain,
    ...upload.missing.map((part) => `We saw this but couldn't read it: ${part}`),
  ];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
      {original && (
        <div className="min-w-0 lg:order-2">
          <h3 className="m-0 mb-2 text-[16px] text-neutral-900">What you added</h3>
          {original.type === "text" ? (
            <p className="m-0 max-h-60 overflow-y-auto rounded-2xl border border-neutral-300 bg-neutral-200 p-3 text-[15px] break-words whitespace-pre-wrap text-neutral-800 lg:max-h-[60vh]">
              {original.text}
            </p>
          ) : (
            <OriginalImages images={images} />
          )}
        </div>
      )}

      <div className="flex min-w-0 flex-col gap-5">
        {notes.length > 0 && (
          <Notice title="We weren't sure about">
            <ul className="m-0 list-disc pl-5">
              {notes.map((note, index) => (
                <li key={index}>{note}</li>
              ))}
            </ul>
          </Notice>
        )}

        {draft.map((entry, index) => (
          <Entry
            key={index}
            entry={entry}
            known={known}
            isFromImage={upload.kind === "images"}
            isOneOfSeveral={draft.length > 1}
            onChange={(changes) => set(index, changes)}
          />
        ))}

        <div className="sticky bottom-0 -mx-1 flex flex-col gap-3 border-t border-neutral-300 bg-neutral-100 px-1 pt-4 pb-[max(20px,env(safe-area-inset-bottom))]">
          <p role="alert" className="m-0 text-[15px] text-danger-600 empty:hidden">
            {problem}
          </p>
          {isUndecided && (
            <p className="m-0 text-[15px] text-neutral-700">
              Say whether it&apos;s already on the trip before adding it.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            {adding.length > 0 || isUndecided ? (
              <Button
                size="lg"
                className="flex-1 sm:flex-none"
                disabled={isBusy || isUndecided}
                onClick={confirm}
              >
                Add to trip
              </Button>
            ) : (
              <p className="m-0 self-center text-[15px] text-neutral-700">Nothing left to add.</p>
            )}
            <Button size="lg" variant="secondary" disabled={isBusy} onClick={discard}>
              Discard
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Entry({
  entry: { item, issues, matches, isAdding, isEditing, who },
  known,
  isFromImage,
  isOneOfSeveral,
  onChange,
}: {
  entry: ReviewDraft[number];
  known: KnownNames;
  isFromImage: boolean;
  isOneOfSeveral: boolean;
  onChange: (changes: Partial<ReviewDraft[number]>) => void;
}) {
  const { travellers } = useTravellers();
  const title = titleOf(item);
  const read = whoOf(
    { category: item.category, people: item.people.filter(Boolean) },
    undefined,
    travellers,
    known,
  );
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-4 rounded-2xl border border-neutral-300 p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="m-0 min-w-0 text-[17px] leading-6 break-words text-neutral-900">{title}</h3>
        <Button
          variant="secondary"
          className="shrink-0"
          aria-expanded={isEditing}
          onClick={() => onChange({ isEditing: !isEditing })}
        >
          {isEditing ? "Done" : "Edit"}
        </Button>
      </div>

      {issues.length > 0 && (
        <Notice title="Check these">
          <ul className="m-0 list-disc pl-5">
            {issues.map((issue, index) => (
              <li key={index}>{capitalise(issue)}</li>
            ))}
          </ul>
        </Notice>
      )}

      {isEditing ? (
        <ItemFields item={item} onChange={(item) => onChange({ item })} />
      ) : (
        <Facts item={item} />
      )}

      {isAdding !== false && (
        <WhoPicker
          value={who ?? read.on}
          hint={namesHint(read.names)}
          onChange={(on) => onChange({ who: sameWho(on, read.on) ? null : on })}
        />
      )}

      {isFromImage && (
        <p className="m-0 text-[15px] text-neutral-700">
          {item.reference ? (
            <>
              <strong className="font-medium">Check the reference</strong> against your image.
              Letters and numbers can look alike, such as O and 0, or I and 1.
            </>
          ) : (
            "We didn't read a booking reference. If your image shows one, add it with Edit."
          )}
        </p>
      )}

      {matches.length > 0 && (
        <Duplicate
          matches={matches}
          isAdding={isAdding}
          onChoose={(isAdding) => onChange({ isAdding })}
        />
      )}
      {matches.length === 0 && isOneOfSeveral && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[16px]">
          <input
            type="checkbox"
            className="size-5 accent-trip-stay"
            checked={isAdding ?? false}
            onChange={(event) => onChange({ isAdding: event.target.checked })}
          />
          Add this one
        </label>
      )}
    </section>
  );
}

function Duplicate({
  matches,
  isAdding,
  onChoose,
}: {
  matches: TripItemMatch[];
  isAdding: boolean | null;
  onChoose: (isAdding: boolean) => void;
}) {
  const choices = [
    { value: false, label: "It's the same, so leave this one out" },
    { value: true, label: "It's different, so add it too" },
  ];
  return (
    <fieldset className="m-0 rounded-2xl border border-accent-400 bg-accent-100 px-4 pt-2 pb-3">
      <legend className="px-1 text-[15px] font-medium text-accent-800">
        Is this already on the trip?
      </legend>
      <ul className="m-0 mb-1 list-none p-0 text-[16px]">
        {matches.map((match) => (
          <li key={match.id}>
            {[match.title, match.startsLocal && formatTime(match.startsLocal)]
              .filter(Boolean)
              .join(" · ")}
          </li>
        ))}
      </ul>
      {choices.map(({ value, label }) => (
        <label
          key={label}
          className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[16px]"
        >
          <input
            type="radio"
            className="size-5 shrink-0 accent-trip-stay"
            checked={isAdding === value}
            onChange={() => onChoose(value)}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

/** Everything that was read, as it stands. */
function Facts({ item }: { item: ReviewItem }) {
  const isFlight = item.category === "flight";
  const facts: [string, ReactNode][] = isFlight
    ? item.segments.flatMap((leg, index): [string, ReactNode][] => [
        [
          `Flight ${index + 1}`,
          [leg.flightNumber ?? "Number not given", leg.airline].filter(Boolean).join(" · "),
        ],
        ["Departs", legEnd(leg.departure)],
        ["Arrives", legEnd(leg.arrival)],
      ])
    : [
        ["Kind", capitalise(item.kind)],
        ["Starts", withZone(item.startsLocal, item.timeZone)],
        ["Ends", item.endsLocal && withZone(item.endsLocal, item.endTimeZone ?? item.timeZone)],
        [item.endLocation ? "From" : "Where", item.location],
        ["To", item.endLocation],
      ];
  facts.push(
    [
      "Reference",
      item.reference && <span className="font-mono text-[16px]">{item.reference}</span>,
    ],
    ["Booked with", item.provider],
    ["People", item.people.filter(Boolean).join(", ")],
    ...item.details.map(({ label, value }): [string, ReactNode] => [label, value]),
    ...(isFlight ? [] : item.privateDetails).map(({ label, value }): [string, ReactNode] => [
      `${label} (private)`,
      value,
    ]),
    ["Price (private)", item.price],
    ["Summary", isFlight ? null : item.summary],
  );
  return (
    <dl className="m-0 grid grid-cols-[minmax(0,2fr)_minmax(0,5fr)] gap-x-4 gap-y-1.5 text-[16px]">
      {facts
        .filter(([, value]) => value)
        .map(([label, value], index) => (
          <div key={index} className="contents">
            <dt className="break-words text-neutral-600">{label}</dt>
            <dd className="m-0 break-words text-neutral-900 tabular-nums">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

// Times are stored as printed, so format them as UTC to show exactly that.
const day = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "2027-06-12T09:00" → "Sat, 12 Jun 2027, 09:00". */
function formatTime(local: string): string {
  const [date, time] = local.split("T");
  const at = new Date(`${date}T00:00:00Z`);
  return [Number.isNaN(at.getTime()) ? date : day.format(at), time].filter(Boolean).join(", ");
}

/** The place whose clocks a time is on, from "Africa/Casablanca". */
const withZone = (local: string | null, zone: string | null) => {
  if (!local) return "Date not given";
  const place = local.includes("T") && zone?.split("/").at(-1)?.replaceAll("_", " ");
  return formatTime(local) + (place ? ` (${place} time)` : "");
};

type LegEnd = Extract<ReviewItem, { category: "flight" }>["segments"][number]["departure"];
const legEnd = ({ airport, localTime, timeZone }: LegEnd) =>
  `${airport ?? "Airport not given"} · ${withZone(localTime, timeZone)}`;

const titleOf = (item: ReviewItem) =>
  item.category === "flight"
    ? `${item.provider} flight`.trim().replace(/^f/, "F")
    : item.title || "No title";

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
