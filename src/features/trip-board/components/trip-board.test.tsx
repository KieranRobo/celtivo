import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EditContext } from "@/features/item-editing/components/edit-button";
import { flight, item, leg, stay } from "@/features/trip-items/test-items";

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
const sam = flight(
  "sam",
  ["SMITH/SAM MR"],
  [
    leg("LGW 2027-06-11T07:10", "AGP 2027-06-11T11:00"),
    leg("AGP 2027-06-14T18:30", "LGW 2027-06-14T20:25", "U28602"),
  ],
);
const jack = flight(
  "jack",
  ["BYRNE/JACK MR"],
  [leg("DUB 2027-06-11T15:55", "AGP 2027-06-11T20:15", "FR7052")],
);
const now = Date.parse("2027-06-12T14:20:00+02:00");
const dayBefore = now - 2 * 86_400_000;

afterEach(() => vi.useRealTimers());

describe("TripBoard", () => {
  it("shows what's on now, what's next, and the hotel alongside", () => {
    render(<TripBoard items={[hotel, kayak, lunch]} now={now} />);

    expect(screen.getByRole("region", { name: "On now" })).toHaveTextContent(
      /40 min left.*Lunch.*13:30 to 15:00/,
    );
    expect(screen.getByRole("region", { name: "Next" })).toHaveTextContent("in 4 h 10 min");
    expect(screen.getByRole("list", { name: "Also on now" })).toHaveTextContent("Hotel Sol");
    expect(screen.getByText("1 done")).toBeInTheDocument();
  });

  it("marks every card for live updates, and says who added it", () => {
    const items = [hotel, kayak, { ...lunch, addedBy: "Sam" }];
    const { container } = render(<TripBoard items={items} now={now} />);
    const marks = [...container.querySelectorAll<HTMLElement>("[data-live]")];
    expect(marks.map(({ dataset }) => dataset.live)).toEqual([
      "item-lunch",
      "item-kayak",
      "item-hotel", // On now.
      "item-hotel", // Checking out, after the kayak tour.
      "item-hotel", // Checking in, done.
    ]);
    expect(marks[0]).toHaveTextContent("Added by Sam");
  });

  it("lets every entry be edited, wherever it is and however little it says", () => {
    const edit = vi.fn();
    const items = [hotel, kayak, lunch, sam, jack];
    const board = <TripBoard items={items} now={now} />;
    const { container, rerender } = render(<EditContext value={edit}>{board}</EditContext>);
    const entries = [...container.querySelectorAll<HTMLElement>("[data-live]")].filter(
      (entry) => !entry.closest('[aria-label="Arrivals"], [aria-label="Still missing"]'),
    );
    for (const entry of entries) {
      const id = entry.dataset.live!.replace("item-", "");
      fireEvent.click(within(entry).getAllByRole("button", { name: /^Edit /, hidden: true })[0]);
      expect(edit).toHaveBeenLastCalledWith(id);
    }
    expect(new Set(edit.mock.calls.flat())).toEqual(new Set(items.map(({ id }) => id)));
    expect(within(container).getByRole("region", { name: "On now" })).not.toHaveTextContent(
      "Details",
    );

    // Someone just looking isn't offered it.
    rerender(board);
    expect(screen.queryByRole("button", { name: /^Edit /, hidden: true })).not.toBeInTheDocument();
  });

  it("moves on as time passes", () => {
    vi.useFakeTimers({ now });
    render(<TripBoard items={[kayak, lunch]} now={now} />);
    act(() => vi.advanceTimersByTime(45 * 60_000));

    expect(screen.queryByRole("region", { name: "On now" })).not.toBeInTheDocument();
    const lead = screen.getByRole("region", { name: "Up next" });
    expect(lead).toHaveTextContent("Free until 18:30");
    expect(lead).toHaveTextContent("Kayak tour");
  });

  it("finds a missing return flight", () => {
    render(<TripBoard items={[jack]} now={dayBefore} />);
    expect(screen.getByRole("region", { name: "Still missing" })).toHaveTextContent("Jack Byrne");
  });

  it("shows who lands and leaves when", () => {
    render(<TripBoard items={[sam, jack]} now={dayBefore} />);
    const arrivals = within(screen.getByRole("region", { name: "Arrivals" }));
    const [samLands, jackLands, samLeaves] = arrivals.getAllByRole("listitem");
    expect(samLands).toHaveTextContent("Fri 11 Jun, 11:00 Sam Smith");
    expect(jackLands).toHaveTextContent("Fri 11 Jun, 20:15 Jack Byrne");
    expect(jackLands).toHaveTextContent("AGP from DUB · FR7052");
    expect(samLeaves).toHaveTextContent("Mon 14 Jun, 18:30 Sam Smith");
  });

  it("leaves arrivals out when everyone is on the same flights", () => {
    const [there, back] = sam.legs;
    const group = ["SMITH/SAM MR", "BYRNE/JACK MR"];
    const items = [flight("there", group, [there]), flight("back", group, [back])];
    render(<TripBoard items={items} now={dayBefore} travellers={["Sam", "Jack"]} />);
    expect(screen.queryByRole("region", { name: "Arrivals" })).not.toBeInTheDocument();
    // The whole group, so nobody is named.
    expect(document.body).not.toHaveTextContent(/On the booking/);
  });

  it("shows a journey's two ends, and the gap until the next", () => {
    const coach = item("coach", {
      category: "transport",
      kind: "airport coach",
      title: "Coach to the hills",
      provider: "Fake Coaches",
      location: "Bay 5, then the square",
      startsLocal: "2027-06-11T12:30",
      endsLocal: "2027-06-11T14:00",
      timeZone: "Europe/Madrid",
      people: ["Sam Smith"],
    });
    render(
      <TripBoard
        items={[sam, coach]}
        now={dayBefore}
        travellers={["Sam", "Jack"]}
        airports={{ LGW: "London Gatwick" }}
      />,
    );
    const lead = screen.getByRole("region", { name: "Up next" });
    expect(lead).toHaveTextContent(/U28601.*07:10.*London Gatwick.*2 h 50 min.*11:00.*AGP/);
    expect(lead).toHaveTextContent("On the booking: Sam");
    expect(screen.getByText("1 h 30 min until the coach")).toBeInTheDocument();
    const next = screen.getByRole("region", { name: "After that" });
    expect(next).toHaveTextContent(/Fake Coaches.*12:30 Leaves.*1 h 30 min.*14:00 Arrives/);
    expect(within(next).getByText("Bay 5, then the square")).toBeInTheDocument();
  });

  it("leads with today on a day with nothing booked", () => {
    render(<TripBoard items={[hotel]} now={now} />);
    const day = screen.getByRole("region", { name: "Today" });
    expect(day).toHaveTextContent("Today, Sat 12 JunDay 2 of 4Nothing booked today");
    expect(day).toHaveTextContent("Next up: Check out of Hotel Sol, Mon 14 Jun, 11:00");
    expect(screen.getByText("Tomorrow")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Up next" })).not.toBeInTheDocument();
  });

  it("leaves arrivals out for a single booking, and once every flight is over", () => {
    const { rerender } = render(<TripBoard items={[sam, hotel]} now={dayBefore} />);
    expect(screen.queryByRole("region", { name: "Arrivals" })).not.toBeInTheDocument();

    const flights = [sam, jack];
    // Jack has landed, but Sam still has a flight home.
    rerender(<TripBoard key="during" items={flights} now={now} />);
    expect(screen.getByRole("region", { name: "Arrivals" })).toBeInTheDocument();
    rerender(<TripBoard key="after" items={flights} now={now + 7 * 86_400_000} />);
    expect(screen.queryByRole("region", { name: "Arrivals" })).not.toBeInTheDocument();
  });

  it("says when nothing is booked, and when it's all over", () => {
    const { rerender } = render(<TripBoard items={[]} now={now} />);
    expect(screen.getByRole("region", { name: "Nothing booked yet" })).toBeInTheDocument();

    rerender(<TripBoard key="later" items={[lunch]} now={now + 86_400_000} />);
    expect(screen.getByRole("region", { name: "All done" })).toBeInTheDocument();
  });
});
