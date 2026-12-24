"use client";

import { useRouter } from "next/navigation";
import {
  Component,
  createContext,
  createRef,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";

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
  setIsHeld: (isHeld: boolean) => void;
};

const LiveContext = createContext<Live>({ status: null, isWaiting: false, setIsHeld: () => {} });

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
  const [isHeld, setIsHeld] = useState(false);
  const [isRefreshing, startRefresh] = useTransition();
  const [announcement, setAnnouncement] = useState({ text: "", count: 0 });
  /** The last refresh: which answer it was for, so that each causes one at most. */
  const last = useRef({ answer: 0, fingerprint: "", at: 0 });

  // An answer left from an earlier visit is older than the page.
  const latest = isFetchedAfterMount ? data : undefined;
  const fingerprint = latest?.fingerprint ?? rendered.fingerprint;
  const isBehind = fingerprint !== rendered.fingerprint;

  useEffect(() => {
    if (!isBehind || isHeld || isRefreshing || last.current.answer === dataUpdatedAt) return;
    const now = Date.now();
    if (last.current.fingerprint === fingerprint && now - last.current.at < TRY_AGAIN_MS) return;
    last.current = { answer: dataUpdatedAt, fingerprint, at: now };
    startRefresh(() => router.refresh());
  }, [isBehind, isHeld, isRefreshing, dataUpdatedAt, fingerprint, router]);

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
        setIsHeld,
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
  const { isWaiting, setIsHeld } = useContext(LiveContext);
  useEffect(() => {
    setIsHeld(isHeld);
    return () => setIsHeld(false);
  }, [isHeld, setIsHeld]);
  return { isWaiting };
}

/** "Reading 1 email…", while there's something to wait for. */
export function WorkLine() {
  const { status } = useContext(LiveContext);
  const reading = status?.reading ?? 0;
  return (
    <span className="text-accent-700">
      <span role="status">
        {reading > 0 && `Reading ${reading} ${reading === 1 ? "email" : "emails"}…`}
      </span>
      {/* Not read out: the result is, when it comes. */}
      {reading === 0 && status?.isArranging && "Arranging the page…"}
    </span>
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
