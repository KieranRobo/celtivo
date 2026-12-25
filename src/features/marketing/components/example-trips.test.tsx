import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ExampleTrips } from "./example-trips";

const AIRPORTS = { LGW: "London Gatwick", BCN: "Barcelona" };

// Each trip is stopped at its own moment, so what the real board makes of it never changes.
describe("ExampleTrips", () => {
  it("shows a trip under way, with what's on now, next and missing", () => {
    render(<ExampleTrips airports={AIRPORTS} />);

    expect(screen.getByText("Day 2 of 4")).toBeInTheDocument();
    const lead = screen.getByRole("region", { name: "On now" });
    expect(lead).toHaveTextContent("Lunch at Taberna Falsa");
    expect(lead).toHaveTextContent("40 min left");
    expect(screen.getByRole("region", { name: "Next" })).toHaveTextContent("Surf lesson");
    expect(screen.getByRole("region", { name: "Still missing" })).toHaveTextContent(
      /^Still missingJack has no return flight yet$/,
    );
  });

  it("switches to a trip still to come, and one between cities", async () => {
    render(<ExampleTrips airports={AIRPORTS} />);

    await userEvent.click(screen.getByRole("button", { name: /^Ski week/ }));
    expect(screen.getByText("Starts in 3 days")).toBeInTheDocument();
    const flight = screen.getByRole("region", { name: "Up next" });
    expect(flight).toHaveTextContent("LGW to BCN");
    expect(flight).toHaveTextContent("London Gatwick");
    expect(flight).toHaveTextContent("On the booking: Sam, Aoife, Tom");
    expect(screen.getByRole("region", { name: "Still missing" })).toHaveTextContent(
      /^Still missingPriya has no return flight yet$/,
    );

    await userEvent.click(screen.getByRole("button", { name: /^Two weeks/ }));
    expect(screen.getByRole("region", { name: "On now" })).toHaveTextContent("Shinkansen to Kyoto");
    expect(screen.getByRole("list", { name: "Also on now" })).toHaveTextContent(
      "Suitcases to Kyoto",
    );
    expect(screen.getByRole("region", { name: "Still missing" })).toHaveTextContent(
      /^Still missingOscar has no return flight yet$/,
    );
  });
});
