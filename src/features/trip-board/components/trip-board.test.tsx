import { act, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { flight, item, leg, stay } from "@/features/trip-page/test-items";
import type { BlockView, TripPageView } from "@/features/trip-page/view";

import { TripBoard } from "./trip-board";

const lunch = item("lunch", {
  category: "food",
  title: "Lunch",
  startsLocal: "2027-06-12T13:30",
  endsLocal: "2027-06-12T15:00",
  timeZone: "Europe/Madrid",
});
const kayak = item("kayak", {
  title: "Kayak tour",
  startsLocal: "2027-06-12T18:30",
  timeZone: "Europe/Madrid",
});
const hotel = stay("hotel", {
  title: "Hotel Sol",
  startsLocal: "2027-06-11T15:00",
  endsLocal: "2027-06-14T11:00",
});
const now = Date.parse("2027-06-12T14:20:00+02:00");

const page = (blocks: BlockView[], headline: string | null = null): TripPageView => ({
  headline,
  gaps: [],
  blocks,
  items: [],
});

afterEach(() => vi.useRealTimers());

describe("TripBoard", () => {
  it("shows what's on now, what's next, and the hotel alongside", () => {
    render(<TripBoard items={[hotel, kayak, lunch]} page={null} now={now} />);

    expect(screen.getByRole("region", { name: "On now" })).toHaveTextContent("Lunch40 min left");
    expect(screen.getByRole("region", { name: "Next" })).toHaveTextContent("in 4 h 10 min");
    expect(screen.getByRole("list", { name: "Also on now" })).toHaveTextContent("Hotel Sol");
    expect(screen.getByText("1 done")).toBeInTheDocument();
  });

  it("marks every card for live updates, and says who added it", () => {
    const items = [hotel, kayak, { ...lunch, addedBy: "Sam" }];
    const { container } = render(<TripBoard items={items} page={null} now={now} />);
    const marks = [...container.querySelectorAll<HTMLElement>("[data-live]")];
    expect(marks.map(({ dataset }) => dataset.live)).toEqual([
      "item-lunch",
      "item-kayak",
      "item-hotel", // Checking out, after the kayak tour.
      "item-hotel", // On now.
      "item-hotel", // Checking in, done.
    ]);
    expect(marks[0]).toHaveTextContent("Added by Sam");
  });

  it("moves on as time passes", () => {
    vi.useFakeTimers({ now });
    render(<TripBoard items={[kayak, lunch]} page={null} now={now} />);
    act(() => vi.advanceTimersByTime(45 * 60_000));

    expect(screen.queryByRole("region", { name: "On now" })).not.toBeInTheDocument();
    const lead = screen.getByRole("region", { name: "Up next" });
    expect(lead).toHaveTextContent("Free until 18:30");
    expect(lead).toHaveTextContent("Kayak tour");
  });

  it("shows Claude's words beside the facts, marked as AI", () => {
    const blocks: BlockView[] = [
      { type: "alert", text: "Two things overlap.", itemIds: ["hotel", "lunch"] },
      { type: "stay", item: hotel, note: "Near the beach." },
      { type: "checklist", title: "To bring", entries: ["Towel"] },
    ];
    render(<TripBoard items={[hotel, lunch]} page={page(blocks, "Nearly there")} now={now} />);

    expect(screen.getByRole("region", { name: "Worth sorting out" })).toHaveTextContent("overlap");
    expect(screen.getByRole("region", { name: "To bring" })).toHaveTextContent("Towel");
    expect(screen.getAllByText("Near the beach.").length).toBeGreaterThan(0);
    expect(screen.getByText("Nearly there")).toBeInTheDocument();
    expect(screen.getAllByText("Notes are written by AI")).toHaveLength(1);
  });

  it("drops a clash once everything in it is over", () => {
    const clash = page([{ type: "alert", text: "Overlap.", itemIds: ["lunch", "kayak"] }]);
    const items = [hotel, lunch, kayak];
    const { rerender } = render(<TripBoard items={items} page={clash} now={now} />);
    expect(screen.getByRole("region", { name: "Worth sorting out" })).toBeInTheDocument();
    rerender(<TripBoard key="later" items={items} page={clash} now={now + 86_400_000} />);
    expect(screen.queryByRole("region", { name: "Worth sorting out" })).not.toBeInTheDocument();
  });

  it("finds a missing return flight without Claude, and shows who lands when with it", () => {
    const jack = flight(
      "f",
      ["BYRNE/JACK MR"],
      [leg("DUB 2027-06-11T15:55", "AGP 2027-06-11T20:15", "FR7052")],
    );
    const dayBefore = now - 2 * 86_400_000;
    const { rerender } = render(<TripBoard items={[jack]} page={null} now={dayBefore} />);
    expect(screen.getByRole("region", { name: "Still missing" })).toHaveTextContent("Jack Byrne");
    expect(screen.queryByText("Notes are written by AI")).not.toBeInTheDocument();

    rerender(
      <TripBoard
        items={[jack]}
        page={page([{ type: "arrivals", items: [jack] }])}
        now={dayBefore}
      />,
    );
    const [landing] = within(screen.getByRole("region", { name: "Arrivals" })).getAllByRole(
      "listitem",
    );
    expect(landing).toHaveTextContent("Fri 11 Jun, 20:15 Jack Byrne");
    expect(landing).toHaveTextContent("AGP from DUB · FR7052");
  });

  it("says when nothing is booked, and when it's all over", () => {
    const { rerender } = render(<TripBoard items={[]} page={null} now={now} />);
    expect(screen.getByRole("region", { name: "Nothing booked yet" })).toBeInTheDocument();

    rerender(<TripBoard key="later" items={[lunch]} page={null} now={now + 86_400_000} />);
    expect(screen.getByRole("region", { name: "All done" })).toBeInTheDocument();
  });
});
