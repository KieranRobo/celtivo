import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { InboundEmail } from "@/features/inbound/schema";
import type { SharedTripItem } from "@/features/trip-items/schema";

import { who } from "@/features/trip-items/test-items";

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

const aiSpend = {
  dollars: 0.0042,
  emailsRead: 5,
  uploadsRead: 1,
  chatCalls: 0,
  unpricedModels: [],
};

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
  who: who([], { names: [{ name: "Aoife Byrne", is: null, isRemembered: false }] }),
  addedBy: "Kieran",
  details: [{ label: "Bring", value: "Passport" }],
  legs: [],
  needsCheck: false,
  duplicateNote: null,
  endLocation: null,
  version: 0,
  duplicate: null,
  issues: [],
  mustFix: false,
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
      now={Date.parse("2027-01-10T12:00:00Z")}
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
    // Under the name until there's a dated plan, and with the other details.
    expect(screen.getAllByText("Chamonix, France")).toHaveLength(2);
    expect(screen.getByText("2 people")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "You're Kieran" })).toBeInTheDocument();
    // No rough dates were given, and there are no bookings to go by.
    expect(screen.queryByText("Rough dates")).not.toBeInTheDocument();
  });

  it("copies the trip link", async () => {
    const user = userEvent.setup();
    render(dashboard());

    expect(screen.getByText(trip.url)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Copy link" }));

    expect(await navigator.clipboard.readText()).toBe(trip.url);
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("starts an empty trip with the link and the ways to add a booking", () => {
    const { rerender } = render(dashboard());

    expect(screen.getByRole("region", { name: "Send the group the link" })).toBeInTheDocument();
    const whatsApp = screen.getByRole("link", { name: "Send on WhatsApp" });
    expect(new URL(whatsApp.getAttribute("href")!).searchParams.get("text")).toContain(trip.url);
    expect(screen.getByRole("region", { name: "Then add a booking" })).toHaveTextContent(
      travellers[0].inboundAddress,
    );

    // Once there's a plan, the plan leads and sharing moves below it.
    rerender(dashboard({ items: [ferry] }));
    expect(screen.queryByText("Send the group the link")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Share the trip" })).toBeInTheDocument();
    expect(screen.getByText(trip.url)).toBeInTheDocument();
    expect(screen.getByText(travellers[0].inboundAddress)).toBeInTheDocument();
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
      startsLocal: "2027-02-06T22:15",
      endsLocal: "2027-02-07",
      people: ["EXAMPLE/KIERAN MR"],
      who: who(["t1"], { names: [{ name: "Kieran Example", is: "t1", isRemembered: false }] }),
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

    const lead = screen.getByRole("region", { name: "Up next" });
    expect(lead).toHaveTextContent("British Airways flight");
    expect(screen.getByRole("heading", { name: "Saturday 6 Feb" })).toBeInTheDocument();
    expect(lead).toHaveTextContent(/22:15.*London Heathrow.*Time not given.*Sun 7 Feb/);
    expect(lead).toHaveTextContent("British Airways · Flight number not given");
    expect(lead).toHaveTextContent("Just you");
    expect(screen.getByText("6 Feb 2027 to 7 Feb 2027")).toBeInTheDocument();
    expect(lead).toHaveTextContent("Check this");
  });

  it("shows any other item, and marks only those with something to check", () => {
    const dinner = { ...ferry, id: "i2", title: "Dinner", startsLocal: null, endsLocal: null };
    render(dashboard({ items: [dinner, ferry] }));

    const lead = screen.getByRole("region", { name: "Up next" });
    expect(lead).toHaveTextContent("Ferry to Tangier");
    expect(lead).toHaveTextContent(/09:00 Leaves.*09:00 Arrives Casablanca time/);
    expect(lead).toHaveTextContent("Tarifa port");
    expect(lead).toHaveTextContent("On the booking: Aoife Byrne");
    expect(lead).toHaveTextContent("Bring: Passport");
    expect(lead).toHaveTextContent("Added by Kieran");
    expect(screen.getByRole("region", { name: "No date yet" })).toHaveTextContent("Dinner");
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
