"use client";

import { useRouter } from "next/navigation";
import {
  Component,
  createContext,
  createRef,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";

import { useFloorRef } from "../floor";
import { settle, takeSnapshot, type Changes, type Snapshot } from "../keep-place";
import type { TripStatus } from "../schema";
import { useTripStatus } from "../use-trip-status";

/** How soon to try again when a refresh didn't bring the page up to date. */
const TRY_AGAIN_MS = 60_000;

type Live = {
  /** Null once we've lost touch with the server. */
  status: TripStatus | null;
  /** The trip has changed, but the page is being held as it is. */
  isWaiting: boolean;
  /** Holds the page until the function it returns is called. */
  hold: () => () => void;
};

const LiveContext = createContext<Live>({ status: null, isWaiting: false, hold: () => () => {} });

/** Keeps the trip page up to date while it's open. The design is in docs/product/trip-page.md. */
export function LiveTrip({
  slug,
  rendered,
  children,
}: {
  slug: string;
  /** The trip's status from just before the server read what `children` shows. */
  rendered: TripStatus;
  children: ReactNode;
}) {
  const router = useRouter();
  const { data, dataUpdatedAt, isFetchedAfterMount, isError } = useTripStatus(slug);
  // A count, because an upload and an edit can both be unfinished.
  const [holders, setHolders] = useState(0);
  const isHeld = holders > 0;
  const hold = useCallback(() => {
    setHolders((count) => count + 1);
    return () => setHolders((count) => count - 1);
  }, []);
  const [isRefreshing, startRefresh] = useTransition();
  const [announcement, setAnnouncement] = useState({ text: "", count: 0 });
  /** The last refresh: which answer it was for, so that each causes one at most, and what the page showed. */
  const last = useRef({ answer: 0, fingerprint: "", from: "", at: 0 });

  // An answer left from an earlier visit is older than the page.
  const latest = isFetchedAfterMount ? data : undefined;
  const fingerprint = latest?.fingerprint ?? rendered.fingerprint;
  const from = rendered.fingerprint;
  const isBehind = fingerprint !== from;

  useEffect(() => {
    if (!isBehind || isHeld || isRefreshing || last.current.answer === dataUpdatedAt) return;
    const now = Date.now();
    // Only if the page hasn't changed since: a trip can go back to how it was, when an item is deleted.
    const isRepeat = last.current.fingerprint === fingerprint && last.current.from === from;
    if (isRepeat && now - last.current.at < TRY_AGAIN_MS) return;
    last.current = { answer: dataUpdatedAt, fingerprint, from, at: now };
    startRefresh(() => router.refresh());
  }, [isBehind, isHeld, isRefreshing, dataUpdatedAt, fingerprint, from, router]);

  const announce = ({ newItems, isDifferent }: Changes) => {
    if (!isDifferent) return;
    const text =
      newItems > 0
        ? `${newItems} new ${newItems === 1 ? "item" : "items"} on the trip.`
        : "The trip has been updated.";
    setAnnouncement(({ count }) => ({ text, count: count + 1 }));
  };

  return (
    <LiveContext
      value={{
        status: isError ? null : (latest ?? rendered),
        isWaiting: isBehind && isHeld,
        hold,
      }}
    >
      <KeepPlace version={rendered.fingerprint} onChange={announce}>
        {children}
      </KeepPlace>
      <p role="status" className="sr-only">
        {/* A new element each time, or the same words twice would be read out once. */}
        <span key={announcement.count}>{announcement.text}</span>
      </p>
    </LiveContext>
  );
}

/**
 * Holds the page as it is while `isHeld`, and says whether the trip has changed meanwhile. A refresh
 * keeps what's on the page unless the server is down or has just been deployed: then Next loads the whole
 * page again, and anything unfinished on it is lost.
 */
export function useHoldPage(isHeld: boolean): { isWaiting: boolean } {
  const { isWaiting, hold } = useContext(LiveContext);
  useEffect(() => (isHeld ? hold() : undefined), [isHeld, hold]);
  return { isWaiting };
}

/** "Reading 1 email…", while there's something to wait for. Floats, so that nothing moves for it. */
export function WorkLine() {
  const reading = useContext(LiveContext).status?.reading ?? 0;
  const floor = useFloorRef("work-line");
  return (
    // Always there, or screen readers would miss the words arriving.
    <p
      role="status"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-30 m-0 flex justify-center"
    >
      {reading > 0 && (
        <span
          ref={floor}
          className="flex items-center gap-2.5 rounded-full border-2 border-ink bg-neutral-100 px-4 py-2 text-[15px] font-bold text-ink"
        >
          <span
            aria-hidden
            className="size-2.5 rounded-full bg-trip-stay motion-safe:animate-pulse"
          />
          {`Reading ${reading} ${reading === 1 ? "email" : "emails"}…`}
        </span>
      )}
    </p>
  );
}

type KeepPlaceProps = {
  version: string;
  onChange: (changes: Changes) => void;
  children: ReactNode;
};

/** A class, because only getSnapshotBeforeUpdate runs right before React changes the DOM. */
class KeepPlace extends Component<KeepPlaceProps> {
  root = createRef<HTMLDivElement>();

  getSnapshotBeforeUpdate(previous: KeepPlaceProps): Snapshot | null {
    const isNewPage = previous.version !== this.props.version;
    return isNewPage && this.root.current ? takeSnapshot(this.root.current) : null;
  }

  componentDidUpdate(_: KeepPlaceProps, __: unknown, snapshot: Snapshot | null) {
    if (snapshot && this.root.current) this.props.onChange(settle(this.root.current, snapshot));
  }

  render() {
    return <div ref={this.root}>{this.props.children}</div>;
  }
}
