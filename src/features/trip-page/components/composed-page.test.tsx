import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { flight, item, leg, stay } from "../test-items";
import type { TripPageView } from "../view";
import { ComposedPage } from "./composed-page";

const view = (changes: Partial<TripPageView>): TripPageView => ({
  headline: null,
  gaps: [],
  blocks: [],
  items: [],
  ...changes,
});

describe("ComposedPage", () => {
  it("labels AI notes once, and only when there are some", () => {
    const hotel = stay("s", { title: "Hotel Sol" });
    const { rerender } = render(
      <ComposedPage page={view({ blocks: [{ type: "stay", item: hotel, note: null }] })} />,
    );
    expect(screen.queryByText("Notes are written by AI")).not.toBeInTheDocument();
    rerender(
      <ComposedPage
        page={view({ headline: "Hello", blocks: [{ type: "stay", item: hotel, note: "Near" }] })}
      />,
    );
    expect(screen.getAllByText("Notes are written by AI")).toHaveLength(1);
  });

  it("shows who lands and leaves when", () => {
    const sam = {
      ...flight(
        "f",
        ["SMITH/SAM MR"],
        [
          leg("LGW 2027-06-11T22:10", "AGP 2027-06-12T02:00"),
          leg("AGP 2027-06-14T18:30", "LGW 2027-06-14T20:25", "U28606"),
        ],
      ),
      needsCheck: true,
    };
    render(
      <ComposedPage page={view({ blocks: [{ type: "arrivals", items: [sam] }], items: [sam] })} />,
    );
    const [landing, leaving] = within(
      screen.getByRole("region", { name: "Arrivals" }),
    ).getAllByRole("listitem");
    expect(landing).toHaveTextContent("Sat 12 Jun, 02:00 Sam Smith");
    expect(landing).toHaveTextContent("AGP from LGW · U28601");
    expect(landing).toHaveTextContent("Leaves Fri 11 Jun, 22:10");
    expect(landing).toHaveTextContent("Check this");
    expect(leaving).toHaveTextContent("Mon 14 Jun, 18:30 Sam Smith");
    expect(leaving).toHaveTextContent("AGP to LGW · U28606");
    expect(leaving).toHaveTextContent("Lands 20:25");
  });

  it("shows a stay, and says what it doesn't know", () => {
    const hotel = stay("s", { title: "Hotel Sol", startsLocal: "2027-06-11T15:00" });
    render(<ComposedPage page={view({ blocks: [{ type: "stay", item: hotel, note: null }] })} />);
    const card = screen.getByRole("region", { name: "Hotel Sol" });
    expect(card).toHaveTextContent("Check inFri 11 Jun15:00");
    expect(card).toHaveTextContent("Check outNo date yet");
  });

  it("shows any item as a card, with the picked details in view", () => {
    const ferry = item("k", {
      title: "Ferry",
      startsLocal: "2027-06-12T09:00",
      endsLocal: "2027-06-12T09:00",
      endTimeZone: "Africa/Casablanca",
      details: [
        { label: "Bring", value: "Passport" },
        { label: "Deck", value: "Two" },
      ],
    });
    render(
      <ComposedPage
        page={view({
          blocks: [{ type: "card", item: ferry, detailLabels: ["Bring"], note: null }],
        })}
      />,
    );
    expect(screen.getByText("Sat 12 Jun, 09:00 to 09:00 (Casablanca time)")).toBeVisible();
    expect(screen.getByText("Passport")).toBeVisible();
    expect(screen.getByText("Two")).not.toBeVisible();
  });

  it("says who added a booking, once even when it flies both ways", () => {
    const legs = [
      leg("LGW 2027-06-11T07:10", "AGP 2027-06-11T11:00"),
      leg("AGP 2027-06-14T18:30", "LGW 2027-06-14T20:25"),
    ];
    const flights = { ...flight("f", ["Sam Smith"], legs), addedBy: "Kieran" };
    const hotel = stay("s", { addedBy: "Aoife" });
    const blocks: TripPageView["blocks"] = [
      { type: "arrivals", items: [flights] },
      { type: "stay", item: hotel, note: null },
    ];
    render(<ComposedPage page={view({ blocks, items: [flights, hotel] })} />);
    expect(screen.getAllByText("Added by Kieran")).toHaveLength(1);
    expect(screen.getByText("Added by Aoife")).toBeVisible();
  });

  it("shows gaps, alerts and checklists", () => {
    render(
      <ComposedPage
        page={view({
          gaps: ["Jack has no return flight yet"],
          blocks: [
            { type: "alert", text: "Two things overlap." },
            { type: "checklist", title: "To bring", entries: ["Towel"] },
          ],
        })}
      />,
    );
    expect(screen.getByRole("region", { name: "Still missing" })).toHaveTextContent("Jack");
    expect(screen.getByRole("region", { name: "Worth sorting out" })).toHaveTextContent("overlap");
    expect(screen.getByRole("region", { name: "To bring" })).toHaveTextContent("Towel");
  });
});
