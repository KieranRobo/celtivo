import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { ItemEditor } from "@/features/item-editing/components/item-editor";
import { TravellerProvider } from "@/features/travellers/components/traveller-provider";
import { YourBoard } from "@/features/trip-board/components/your-board";
import type { SharedTripItem } from "@/features/trip-items/schema";
import { flight, item, leg, who } from "@/features/trip-items/test-items";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const slug = "ski-k3x9q";
const travellers = ["Gwen", "Jimmy", "Kieran"].map((name) => ({
  id: name,
  name,
  inboundAddress: `${name}@x`,
}));
const out = leg("LGW 2027-06-12T10:00", "BCN 2027-06-12T13:10");
const james = { name: "James Example", is: null, isRemembered: false };
const kieran = { name: "Kieran Example", is: "Kieran", isRemembered: false };

let calls: { url: string; body: Record<string, unknown> }[];
let answers: object[];

beforeEach(() => {
  localStorage.setItem(`celtivo-traveller:${slug}`, "Kieran");
  calls = [];
  answers = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (init.method !== "POST") return Response.json({ fingerprint: "a", reading: 0 });
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return Response.json(answers.shift());
  });
});

const show = (items: SharedTripItem[]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TravellerProvider slug={slug} travellers={travellers}>
        <ItemEditor>
          <YourBoard items={items} now={Date.parse("2027-06-10T12:00:00Z")} />
        </ItemEditor>
      </TravellerProvider>
    </QueryClientProvider>,
  );
const rows = () => within(screen.getByRole("group", { name: "Who's on this?" }));
const ticked = () =>
  rows()
    .getAllByRole("button", { pressed: true })
    .map((row) => row.textContent);

it("places a name, saves who it's for, and undoes both", async () => {
  const user = userEvent.setup();
  show([{ ...flight("f", [], [out]), who: who([], { names: [kieran, james] }) }]);
  expect(await screen.findByText("On the booking: Kieran Example, James Example")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Who's this for? LGW to BCN" }));

  // Those it recognises are ticked to begin with, but nothing is saved yet.
  expect(ticked()).toEqual(["Kieranyou"]);
  const question = within(screen.getByRole("region", { name: "Who's James Example?" }));
  // Kieran is on it already.
  expect(question.queryByRole("button", { name: "Me" })).not.toBeInTheDocument();
  await user.click(question.getByRole("button", { name: "Gwen" }));
  await user.click(question.getByRole("button", { name: "Jimmy" }));
  expect(ticked()).toEqual(["Kieranyou", "Jimmy"]);

  const undo = {
    bookings: [{ id: "f", version: 1, on: null }],
    names: [{ name: "James Example", is: null }],
  };
  answers = [{ outcome: "saved", undo }, { outcome: "undone" }];
  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(await screen.findByText("LGW to BCN is for you and Jimmy.")).toBeInTheDocument();
  expect(calls[0]).toEqual({
    url: `/api/trips/${slug}/who`,
    body: {
      travellerId: "Kieran",
      bookings: [{ id: "f", version: 0 }],
      on: ["Jimmy", "Kieran"],
      names: [{ name: "James Example", is: "Jimmy" }],
    },
  });

  await user.click(screen.getByRole("button", { name: "Undo who's on LGW to BCN" }));
  expect(await screen.findByText("Put back who's on LGW to BCN.")).toBeInTheDocument();
  expect(calls[1]).toEqual({
    url: `/api/trips/${slug}/who/undo`,
    body: { travellerId: "Kieran", ...undo },
  });
});

it("offers to add someone the trip doesn't have", async () => {
  const user = userEvent.setup();
  show([{ ...flight("f", [], [out]), who: who([], { names: [kieran, james] }) }]);
  await user.click(await screen.findByRole("button", { name: /^Who's this for/ }));
  answers = [{ id: "James", name: "James", inboundAddress: "james@x" }];
  await user.click(screen.getByRole("button", { name: "Add James to the trip" }));
  expect(await rows().findByRole("button", { name: "James", pressed: true })).toBeVisible();
  expect(calls[0]).toMatchObject({ body: { name: "James" } });
  expect(ticked()).toEqual(["Kieranyou", "James"]);
});

it("shows what someone else chose first, instead of replacing it", async () => {
  const user = userEvent.setup();
  show([item("i", { title: "Dinner", startsLocal: "2027-06-12T20:00", who: who(["Kieran"]) })]);
  await user.click(await screen.findByRole("button", { name: /Change who's on Dinner/ }));
  await user.click(rows().getByRole("button", { name: /^Everyone/ }));
  answers = [
    { outcome: "changed", latest: [{ id: "i", who: who(["Gwen"], { version: 2 }) }] },
    { outcome: "saved", undo: { bookings: [], names: [] } },
  ];
  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Someone else has just changed this.");
  expect(ticked()).toEqual(["Gwen"]);
  await user.click(rows().getByRole("button", { name: /^Kieran/ }));
  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(calls[1].body).toMatchObject({
    bookings: [{ id: "i", version: 2 }],
    on: ["Gwen", "Kieran"],
  });
});

it("makes other people's plans small, and hides them on request", async () => {
  const user = userEvent.setup();
  const [mine, theirs] = [
    flight("mine", ["Gwen", "Kieran"], [out]),
    flight("theirs", ["Jimmy"], [leg("LGW 2027-06-12T09:00", "BCN 2027-06-12T12:10", "FK2")]),
  ];
  show([theirs, mine]);
  const lead = await screen.findByRole("region", { name: "Up next" });
  expect(lead).toHaveTextContent("You and Gwen");
  const row = screen.getByRole("heading", { name: "Jimmy" });
  expect(row.closest("details")).toHaveTextContent("LGW to BCN, 09:00, lands 12:10");

  await user.click(screen.getByRole("radio", { name: "Just mine" }));
  expect(screen.queryByRole("heading", { name: "Jimmy" })).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Arrivals" })).not.toBeInTheDocument();
});
