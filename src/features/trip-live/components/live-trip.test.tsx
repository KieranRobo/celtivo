import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TripStatus } from "../schema";
import { LiveTrip, useHoldPage, WorkLine } from "./live-trip";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => {
  const router = { refresh };
  return { useRouter: () => router };
});

const status = (fingerprint: string, work: Partial<TripStatus> = {}): TripStatus => ({
  fingerprint,
  reading: 0,
  ...work,
});

let answer: TripStatus | "down";
const fetchStatus = vi.fn(async () => {
  if (answer === "down") throw new TypeError("Failed to fetch");
  return Response.json(answer);
});

function Holder({ isHeld }: { isHeld: boolean }) {
  const { isWaiting } = useHoldPage(isHeld);
  return isWaiting ? <p>Waiting</p> : null;
}

const item = (id: string, text = id) => (
  <p key={id} data-live={`item-${id}`}>
    {text}
  </p>
);

/** Renders the page as the server would, and returns a way to do it again. */
function open(rendered: TripStatus, children?: ReactNode) {
  // The app's own default, which must not hold the checks back.
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
  const page = (rendered: TripStatus, children: ReactNode) => (
    <QueryClientProvider client={client}>
      <LiveTrip slug="ski-k3x9q" rendered={rendered}>
        <WorkLine />
        {children}
      </LiveTrip>
    </QueryClientProvider>
  );
  const { rerender } = render(page(rendered, children));
  return (rendered: TripStatus, children?: ReactNode) => rerender(page(rendered, children));
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function setVisible(isVisible: boolean) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(isVisible ? "visible" : "hidden");
  act(() => void window.dispatchEvent(new Event("visibilitychange")));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchStatus);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal("scrollBy", vi.fn());
  answer = status("a");
});

afterEach(() => {
  setVisible(true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  refresh.mockReset();
  fetchStatus.mockClear();
});

describe("LiveTrip", () => {
  it("never refreshes a trip that hasn't changed", async () => {
    open(status("a"));
    await wait(10 * 60_000);
    expect(fetchStatus.mock.calls.length).toBeGreaterThan(35);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refreshes once at the first check when the trip changed while loading", async () => {
    answer = status("b");
    const serve = open(status("a"));
    await wait(0);
    expect(refresh).toHaveBeenCalledTimes(1);

    serve(status("b"));
    await wait(60_000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("doesn't hammer a page that stays out of date", async () => {
    answer = status("b", { reading: 1 });
    open(status("a"));
    await wait(59_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    await wait(4_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("follows a trip that goes back to how it was, as when a new item is deleted", async () => {
    answer = status("b");
    const serve = open(status("a"));
    await wait(0);
    // It changed again before the server read it.
    serve(status("c"));
    answer = status("c");
    await wait(16_000);
    answer = status("b");
    await wait(16_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("checks every 3 seconds while work is in progress, and says so", async () => {
    answer = status("a", { reading: 2 });
    open(status("a"));
    await wait(0);
    expect(screen.getByText("Reading 2 emails…")).toBeInTheDocument();
    fetchStatus.mockClear();
    await wait(9_000);
    expect(fetchStatus).toHaveBeenCalledTimes(3);

    answer = status("a");
    await wait(3_100);
    expect(screen.queryByText(/Reading/)).not.toBeInTheDocument();
    fetchStatus.mockClear();
    await wait(14_000);
    expect(fetchStatus).not.toHaveBeenCalled();
  });

  it("stops while the tab is hidden and checks at once on return", async () => {
    open(status("a"));
    await wait(0);
    setVisible(false);
    fetchStatus.mockClear();
    await wait(5 * 60_000);
    expect(fetchStatus).not.toHaveBeenCalled();

    answer = status("b");
    setVisible(true);
    await wait(0);
    expect(fetchStatus).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("slows down while the server is down, then recovers", async () => {
    answer = "down";
    open(status("a", { reading: 1 }));
    await wait(0);
    // It can't tell any more.
    expect(screen.queryByText(/Reading/)).not.toBeInTheDocument();
    await wait(15_000 + 30_000 + 60_000);
    expect(fetchStatus).toHaveBeenCalledTimes(4);

    answer = status("b");
    await wait(120_100);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("holds the page while something on it is unfinished, then catches up", async () => {
    answer = status("b");
    const serve = open(status("a"), <Holder isHeld />);
    await wait(30_000);
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByText("Waiting")).toBeInTheDocument();

    serve(status("a"), <Holder isHeld={false} />);
    await wait(0);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("stays held until everything unfinished is done", async () => {
    answer = status("b");
    const upload = <Holder key="upload" isHeld />;
    const serve = open(status("a"), [upload, <Holder key="edit" isHeld />]);
    serve(status("a"), [upload, <Holder key="edit" isHeld={false} />]);
    await wait(30_000);
    expect(refresh).not.toHaveBeenCalled();
    serve(status("a"), [upload].slice(1));
    await wait(0);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("announces new items, and changes to what's there", async () => {
    const serve = open(status("a"), [item("1")]);
    serve(status("b"), [item("2"), item("1"), item("3")]);
    expect(screen.getByText("2 new items on the trip.")).toBeInTheDocument();
    serve(status("c"), [item("2", "New time"), item("1"), item("3")]);
    expect(screen.getByText("The trip has been updated.")).toBeInTheDocument();
  });

  it("says nothing when only the order or the AI cost changes", () => {
    const serve = open(status("a"), [item("1"), item("2")]);
    serve(status("b"), [item("2"), item("1"), <p key="cost">$0.01</p>]);
    expect(screen.queryByText(/trip/)).not.toBeInTheDocument();
  });
});
