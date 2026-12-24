import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { InboundEmail } from "@/features/inbound/schema";
import type { SharedTripItem } from "@/features/trip-items/schema";

import type { Trip } from "../schema";
import { TripDashboard } from "./trip-dashboard";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const travellers = [
  { id: "t1", name: "Kieran", inboundAddress: "ski-trip-2027-kieran-7hd2kq9x@celtivo.space" },
  { id: "t2", name: "Sam", inboundAddress: "ski-trip-2027-sam-p4m8w2zc@celtivo.space" },
];

const trip: Trip = {
  id: "1",
  slug: "ski-trip-2027-k3x9q",
  name: "Ski Trip 2027",
  destination: "Chamonix, France",
  createdAt: "2026-10-29T12:00:00.000Z",
  url: "https://celtivo.com/trip/ski-trip-2027-k3x9q",
  inviteUrl: "https://celtivo.com/join/ski-trip-2027-k3x9q",
};

const emails: InboundEmail[] = [
  {
    id: "e1",
    subject: "Your booking at Chalet Marmotte",
    fromName: "Kieran",
    fromAddress: "kieran@example.com",
    addedBy: "Sam",
    receivedAt: "2026-10-29T09:30:00.000Z",
    status: "extracted",
    isIncomplete: false,
  },
];

const aiSpend = { dollars: 0.0042, emailsRead: 5, uploadsRead: 1, unpricedModels: [] };

const ferry: SharedTripItem = {
  id: "i1",
  category: "transport",
  kind: "ferry",
  title: "Ferry to Tangier",
  summary: "Foot passengers.",
  provider: "FRS",
  location: "Tarifa port",
  startsLocal: "2027-06-12T09:00",
  endsLocal: "2027-06-12T09:00",
  timeZone: "Europe/Madrid",
  endTimeZone: "Africa/Casablanca",
  startsAt: "2027-06-12T07:00:00.000Z",
  people: ["Aoife Byrne"],
  addedBy: "Kieran",
  details: [{ label: "Bring", value: "Passport" }],
  legs: [],
  needsCheck: false,
  duplicateNote: null,
};

type Props = Partial<ComponentProps<typeof TripDashboard>>;
const dashboard = (props: Props = {}) => (
  <QueryClientProvider client={new QueryClient()}>
    <TripDashboard
      trip={trip}
      travellers={travellers}
      items={[]}
      emails={[]}
      aiSpend={aiSpend}
      {...props}
    />
  </QueryClientProvider>
);

describe("TripDashboard", () => {
  beforeEach(() => localStorage.setItem(`celtivo-traveller:${trip.slug}`, "t1"));

  it("shows what the organiser entered", () => {
    render(dashboard());

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ski Trip 2027");
    expect(screen.getByText("Created 29 Oct 2026")).toBeInTheDocument();
    expect(screen.getByText("Chamonix, France")).toBeInTheDocument();
    expect(screen.getByText("2 people")).toBeInTheDocument();
    // No rough dates were given.
    expect(screen.getByText("Not set yet")).toBeInTheDocument();
  });

  it("copies the trip link", async () => {
    const user = userEvent.setup();
    render(dashboard());

    expect(screen.getByText(trip.url)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Copy link" }));

    expect(await navigator.clipboard.readText()).toBe(trip.url);
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("copies the visitor's own forwarding address", async () => {
    const user = userEvent.setup();
    render(dashboard());

    await user.click(screen.getByRole("button", { name: "Copy your address" }));

    expect(await navigator.clipboard.readText()).toBe(travellers[0].inboundAddress);
  });

  it("shows a flight in local times, with what the email didn't say", () => {
    const flight: SharedTripItem = {
      ...ferry,
      category: "flight",
      kind: "flight",
      title: "British Airways flight",
      provider: "British Airways",
      people: ["ROBERTSON/KIERAN MR"],
      needsCheck: true,
      legs: [
        {
          airline: null,
          flightNumber: null,
          departure: {
            airport: "LHR",
            localTime: "2027-02-06T22:15",
            timeZone: "Europe/London",
            at: "2027-02-06T22:15:00.000Z",
          },
          arrival: { airport: null, localTime: "2027-02-07", timeZone: null, at: null },
        },
      ],
    };
    render(dashboard({ items: [flight] }));

    const timeline = screen.getByRole("region", { name: "Timeline" });
    expect(timeline).toHaveTextContent("Sat, 6 Feb 2027");
    expect(timeline).toHaveTextContent("LHR 22:15 → Airport not given (Sun 7 Feb)");
    expect(timeline).toHaveTextContent("Flight number not given · British Airways");
    expect(timeline).toHaveTextContent("ROBERTSON/KIERAN MR");
    expect(timeline).toHaveTextContent("Check this");
  });

  it("shows any other item, and marks only those with something to check", () => {
    const dinner = { ...ferry, id: "i2", title: "Dinner", startsLocal: null, endsLocal: null };
    render(dashboard({ items: [dinner, ferry] }));

    const timeline = screen.getByRole("region", { name: "Timeline" });
    const [dated, undated] = within(timeline).getAllByRole("listitem");
    expect(dated).toHaveTextContent("09:00 · Ferry to Tangier");
    expect(dated).toHaveTextContent("Ferry · FRS");
    expect(dated).toHaveTextContent("Until 09:00 (Casablanca time)");
    expect(dated).toHaveTextContent("Bring: Passport");
    expect(dated).toHaveTextContent("Added by Kieran");
    expect(undated).toHaveTextContent("Dinner");
    expect(screen.getByRole("heading", { name: "No date yet" })).toBeInTheDocument();
    expect(screen.queryByText("Check this")).not.toBeInTheDocument();
  });

  it("shows what the trip has cost in AI calls", () => {
    render(dashboard());
    expect(
      screen.getByText("AI cost so far: $0.0042 (5 emails and 1 upload read)"),
    ).toBeInTheDocument();
  });

  it("lists forwarded emails, or says there are none", () => {
    const { rerender } = render(dashboard());
    expect(screen.getByText(/Nothing yet/)).toBeInTheDocument();

    rerender(dashboard({ emails: emails }));
    const list = screen.getByRole("region", { name: "Forwarded emails" });
    expect(list).toHaveTextContent("Your booking at Chalet Marmotte");
    expect(list).toHaveTextContent("Added by Sam · Kieran · kieran@example.com");
    expect(list).toHaveTextContent("29 Oct, 09:30");
    expect(list).toHaveTextContent("Added");

    const incomplete = [{ ...emails[0], isIncomplete: true }];
    rerender(dashboard({ emails: incomplete }));
    expect(list).toHaveTextContent("Needs a look");
  });
});
