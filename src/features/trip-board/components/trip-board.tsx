"use client";

import {
  AirplaneTiltIcon,
  BedIcon,
  CheckIcon,
  ForkKnifeIcon,
  MapPinIcon,
  TicketIcon,
  VanIcon,
} from "@phosphor-icons/react";

import { ItemDetails } from "@/features/trip-items/components/item-details";
import { dayOf, joined, shortDay } from "@/features/trip-items/format";
import type { SharedTripItem, TripItemCategory } from "@/features/trip-items/schema";
import { itemKey } from "@/features/trip-live/keep-place";
import type { TripPageView } from "@/features/trip-page/view";
import { cn } from "@/lib/utils";

import { buildBoard, type Board, type BoardEntry } from "../board";
import { useNow } from "../use-now";
import {
  dayHeading,
  leadLabel,
  placeOf,
  timeLeft,
  timesOf,
  untilOf,
  untilStart,
  whenOf,
} from "../words";
import { Arrivals } from "./arrivals";
import { Note } from "./note";
import { TripAlerts, TripNotes } from "./trip-notes";

/** Each kind of plan has one colour, wherever it appears. */
const KINDS: Record<TripItemCategory, { icon: typeof BedIcon; colour: string }> = {
  flight: { icon: AirplaneTiltIcon, colour: "bg-trip-flight text-neutral-100" },
  stay: { icon: BedIcon, colour: "bg-trip-stay text-neutral-100" },
  transport: { icon: VanIcon, colour: "bg-trip-transport text-ink" },
  food: { icon: ForkKnifeIcon, colour: "bg-trip-food text-ink" },
  activity: { icon: TicketIcon, colour: "bg-trip-activity text-ink" },
  other: { icon: MapPinIcon, colour: "bg-trip-other text-ink" },
};

type Shown = {
  entry: BoardEntry;
  today: string;
  now: number;
  /** What Claude noted about the item, if anything. */
  note: string | undefined;
};

/** What's on now, what's next, then everything else. The sooner it is, the bigger it is. */
export function TripBoard({
  items,
  page,
  now: rendered,
}: {
  items: SharedTripItem[];
  /** Claude's words about the trip. Null when there are none. */
  page: TripPageView | null;
  /** When the server rendered this, in milliseconds. */
  now: number;
}) {
  const now = useNow(rendered);
  if (items.length === 0) {
    return (
      <section
        aria-label="Nothing booked yet"
        className="rounded-[30px] bg-trip-other px-6 py-8 text-ink sm:px-10 sm:py-12"
      >
        <h2 className="m-0 text-[40px] leading-none font-extrabold tracking-[-0.03em] sm:text-[72px]">
          Nothing booked yet
        </h2>
        <p className="m-0 mt-4 max-w-[52ch] text-[17px] font-medium">
          Add a screenshot, or forward a confirmation for a flight, a stay or anything else to your
          own address below. It shows up here.
        </p>
      </section>
    );
  }

  const board = buildBoard(items, now);
  const { today, lead, next, then, ongoing, later, undated, done } = board;
  const notes = notesOf(page);
  const ahead = [lead, next, then, ...ongoing, ...undated, ...later.flatMap((day) => day.entries)];
  const overIds = new Set(done.map(({ item }) => item.id));
  for (const entry of ahead) if (entry) overIds.delete(entry.item.id);
  const show = (entry: BoardEntry): Shown => ({
    entry,
    today,
    now,
    // Once is enough for something that shows at both its start and its end.
    note: entry.edge === "end" ? undefined : notes.get(entry.item.id),
  });

  return (
    <div className="flex flex-col gap-2">
      <div className={cn("grid gap-2", next && "lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]")}>
        {lead ? <Lead {...show(lead)} board={board} /> : done.length > 0 && <AllDone />}
        {next && (
          <div className="grid gap-2 lg:grid-rows-[minmax(0,1fr)_auto]">
            <Next {...show(next)} label={board.isLeadOn ? "Next" : "After that"} />
            {then && <Then {...show(then)} />}
          </div>
        )}
      </div>

      {ongoing.length > 0 && (
        <ul aria-label="Also on now" className="m-0 grid list-none grid-cols-2 gap-2 p-0">
          {ongoing.map((entry) => (
            <Ongoing key={entry.key} {...show(entry)} isWide={ongoing.length === 1} />
          ))}
        </ul>
      )}

      <TripAlerts items={items} page={page} overIds={overIds} />

      {(later.length > 0 || undated.length > 0) && (
        <div className="grid gap-x-12 gap-y-7 px-3 pt-6 pb-4 md:grid-cols-2 lg:grid-cols-3">
          {later.map(({ date, entries }) => (
            <Day
              key={date}
              title={dayHeading(date, today)}
              date={date}
              entries={entries.map(show)}
            />
          ))}
          {undated.length > 0 && <Day title="No date yet" entries={undated.map(show)} />}
        </div>
      )}

      <Arrivals items={items} overIds={overIds} />

      <TripNotes page={page} />

      {done.length > 0 && <Done entries={done} />}
    </div>
  );
}

function Lead({ entry, today, now, note, board }: Shown & { board: Board }) {
  const { icon: KindIcon, colour } = KINDS[entry.item.category];
  const { isLeadOn } = board;
  const left = isLeadOn && timeLeft(entry, today, now);
  return (
    <section
      aria-label={isLeadOn ? "On now" : "Up next"}
      data-live={itemKey(entry.item.id)}
      className={cn(
        "relative flex min-h-[380px] flex-col gap-4 overflow-hidden rounded-[30px] px-[22px] pt-6 pb-6 lg:min-h-[540px] lg:px-10 lg:pt-8 lg:pb-9",
        colour,
      )}
    >
      <KindIcon
        aria-hidden
        weight="bold"
        className="pointer-events-none absolute top-24 -right-12 size-[250px] -rotate-12 opacity-[0.13] lg:size-[460px]"
      />
      <p className="relative m-0 text-[20px] leading-tight font-bold">{leadLabel(board)}</p>
      <h2 className="relative m-0 text-[clamp(40px,14.5vw,58px)] leading-[0.95] font-extrabold tracking-[-0.035em] text-balance [overflow-wrap:anywhere] lg:text-[clamp(64px,7.4vw,104px)]">
        {entry.title}
      </h2>
      <CheckThis item={entry.item} />
      <div className="relative mt-auto flex flex-col gap-3">
        <p className="m-0 text-[34px] leading-none font-extrabold tracking-[-0.02em] lg:text-[46px]">
          {isLeadOn
            ? (left ?? `Started at ${entry.time}`)
            : capitalised(untilStart(entry, today, now))}
        </p>
        {left && (
          <div aria-hidden className="h-3.5 overflow-hidden rounded-full bg-current/20">
            <div
              className="h-full rounded-full bg-current"
              style={{ width: `${((now - entry.start) / (entry.end - entry.start)) * 100}%` }}
            />
          </div>
        )}
        <div className="text-[17px] leading-[1.35] font-medium [overflow-wrap:anywhere]">
          <p className="m-0">
            {joined([isLeadOn ? timesOf(entry) : whenOf(entry, today), placeOf(entry)])}
          </p>
          <More item={entry.item} note={note} />
        </div>
      </div>
    </section>
  );
}

function Next({ entry, today, now, note, label }: Shown & { label: string }) {
  return (
    <section
      aria-label={label}
      data-live={itemKey(entry.item.id)}
      className={cn(
        "flex flex-col justify-between gap-2.5 rounded-[30px] px-[22px] pt-5 pb-[22px] lg:px-[30px] lg:py-7",
        KINDS[entry.item.category].colour,
      )}
    >
      <div className="flex items-baseline justify-between gap-3 text-[18px] leading-tight font-bold">
        <p className="m-0">{label}</p>
        <p className="m-0 text-right">{untilStart(entry, today, now)}</p>
      </div>
      <div>
        <h2 className="m-0 text-[40px] leading-none font-extrabold tracking-[-0.03em] text-balance [overflow-wrap:anywhere] lg:text-[52px]">
          {entry.title}
        </h2>
        <div className="mt-2.5 text-[17px] leading-[1.35] font-medium [overflow-wrap:anywhere]">
          <p className="m-0">{joined([whenOf(entry, today), placeOf(entry)])}</p>
          <CheckThis item={entry.item} />
          <More item={entry.item} note={note} />
        </div>
      </div>
    </section>
  );
}

function Then({ entry, today, note }: Shown) {
  return (
    <section
      aria-label="Then"
      data-live={itemKey(entry.item.id)}
      className="flex items-start gap-3.5 rounded-[30px] bg-ink-raised px-[22px] py-4"
    >
      <Disc category={entry.item.category} />
      <div className="min-w-0 flex-1 text-[16px] leading-[1.35] [overflow-wrap:anywhere]">
        <h2 className="m-0 text-[22px] leading-[1.1] font-extrabold tracking-[-0.02em]">
          {entry.title}
        </h2>
        <p className="m-0 mt-0.5">{joined([whenOf(entry, today), placeOf(entry)])}</p>
        <CheckThis item={entry.item} />
        <More item={entry.item} note={note} />
      </div>
    </section>
  );
}

function Ongoing({ entry, today, now, note, isWide }: Shown & { isWide: boolean }) {
  return (
    <li
      data-live={itemKey(entry.item.id)}
      className={cn(
        "flex flex-wrap content-start items-start gap-3 rounded-3xl bg-neutral-100 px-4 py-3.5 text-ink",
        isWide && "col-span-2",
      )}
    >
      <Disc category={entry.item.category} />
      <div className="min-w-0 flex-[1_1_110px] text-[15px] leading-[1.35] [overflow-wrap:anywhere]">
        <h2 className="m-0 text-[17px] leading-[1.15] font-extrabold tracking-normal">
          {entry.title}
        </h2>
        <p className="m-0">{untilOf(entry, today)}</p>
        <CheckThis item={entry.item} />
        <ItemDetails item={entry.item}>
          {placeOf(entry) && <p className="m-0 mt-1.5">{placeOf(entry)}</p>}
          {note && <Note>{note}</Note>}
        </ItemDetails>
      </div>
      <p className="m-0 text-[16px] font-bold">{timeLeft(entry, today, now)}</p>
    </li>
  );
}

function Day({ title, date, entries }: { title: string; date?: string; entries: Shown[] }) {
  return (
    <section aria-label={title}>
      <h2 className="m-0 mb-1.5 text-[26px] leading-tight font-extrabold tracking-[-0.02em]">
        {title}
        {date && (
          <time dateTime={date} className="ml-2 text-[15px] font-medium tracking-normal">
            {shortDay.format(dayOf(date))}
          </time>
        )}
      </h2>
      <ul className="m-0 list-none p-0">
        {entries.map(({ entry, note }) => (
          <li
            key={entry.key}
            data-live={itemKey(entry.item.id)}
            className="flex items-start gap-3 py-2"
          >
            <Disc category={entry.item.category} />
            <div className="min-w-0 flex-1 text-[14px] leading-[1.35] [overflow-wrap:anywhere]">
              <h3 className="m-0 text-[17px] leading-[1.2] font-bold tracking-normal">
                {entry.title}
              </h3>
              <p className="m-0">
                {joined([
                  // The start is on the right already.
                  entry.time !== timesOf(entry) && entry.date && capitalised(timesOf(entry)),
                  placeOf(entry),
                ])}
              </p>
              <CheckThis item={entry.item} />
              <More item={entry.item} note={note} />
            </div>
            {entry.date && (
              <p className="m-0 text-[17px] font-bold whitespace-nowrap tabular-nums">
                {entry.time ?? "Any time"}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Done({ entries }: { entries: BoardEntry[] }) {
  return (
    <details className="group rounded-[18px] bg-ink-raised">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-2.5 rounded-[18px] px-[18px] text-[16px] font-bold focus-visible:outline-neutral-100 [&::-webkit-details-marker]:hidden">
        <CheckIcon size={20} weight="bold" aria-hidden />
        <span className="flex-1">{entries.length} done</span>
        <span className="underline underline-offset-3 group-open:hidden">Show</span>
        <span className="hidden underline underline-offset-3 group-open:inline">Hide</span>
      </summary>
      <ul className="m-0 grid list-none gap-x-12 px-[18px] pt-1 pb-4 md:grid-cols-2">
        {entries.map((entry) => (
          <li
            key={entry.key}
            data-live={itemKey(entry.item.id)}
            className="py-1.5 text-[15px] leading-[1.35] [overflow-wrap:anywhere]"
          >
            <span className="font-bold">{entry.title}</span>
            <br />
            {joined([shortDay.format(dayOf(entry.date!)), timesOf(entry), placeOf(entry)])}
            <ItemDetails item={entry.item} />
          </li>
        ))}
      </ul>
    </details>
  );
}

function AllDone() {
  return (
    <section
      aria-label="All done"
      className="rounded-[30px] bg-trip-other px-6 py-8 text-ink sm:px-10 sm:py-12"
    >
      <h2 className="m-0 text-[48px] leading-none font-extrabold tracking-[-0.03em] sm:text-[88px]">
        That’s the trip
      </h2>
      <p className="m-0 mt-4 text-[17px] font-medium">
        Everything booked has been and gone. It’s all still below.
      </p>
    </section>
  );
}

function Disc({ category }: { category: TripItemCategory }) {
  const { icon: KindIcon, colour } = KINDS[category];
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", colour)}>
      <KindIcon size={21} weight="bold" aria-hidden />
    </span>
  );
}

function CheckThis({ item }: { item: SharedTripItem }) {
  if (!item.needsCheck) return null;
  return (
    <p className="relative m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] leading-[1.35]">
      <span className="rounded-full border-2 border-current px-2 text-[13px] font-bold">
        Check this
      </span>
      {item.duplicateNote}
    </p>
  );
}

function More({ item, note }: { item: SharedTripItem; note: string | undefined }) {
  return (
    <>
      {note && <Note>{note}</Note>}
      <ItemDetails item={item} />
    </>
  );
}

function notesOf(page: TripPageView | null): Map<string, string> {
  const notes = (page?.blocks ?? []).flatMap((block): [string, string][] =>
    (block.type === "stay" || block.type === "card") && block.note
      ? [[block.item.id, block.note]]
      : [],
  );
  return new Map(notes);
}

const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
