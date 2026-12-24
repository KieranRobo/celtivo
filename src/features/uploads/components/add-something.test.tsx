import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { TravellerProvider } from "@/features/travellers/components/traveller-provider";

import type { PendingUpload } from "../schema";
import { AddSomething } from "./add-something";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const ready: PendingUpload = {
  id: "u1",
  kind: "text",
  status: "ready",
  failure: null,
  uncertain: ["Year taken from the trip dates"],
  missing: [],
  entries: [
    {
      issues: [],
      matches: [{ id: "i9", title: "Casa Falsa", startsLocal: "2027-06-13T20:30" }],
      item: {
        category: "food",
        kind: "dinner",
        title: "Casa Falsa",
        provider: "",
        reference: "BE-7781",
        startsLocal: "2027-06-13T20:30",
        endsLocal: null,
        timeZone: "Europe/Madrid",
        endTimeZone: null,
        location: "Calle Mentira 9",
        people: [],
        details: [],
        privateDetails: [],
        price: "",
        summary: "",
      },
    },
  ],
};

const travellers = [{ id: "t1", name: "Kieran", inboundAddress: "ski-kieran-7hd2kq9x@x" }];

type Call = { method: string; url: string; body: unknown; secret: string | null };
let calls: Call[];
let answers: ((body: unknown) => Response)[];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("celtivo-traveller:ski-k3x9q", "t1");
  refresh.mockClear();
  calls = [];
  answers = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const secret = new Headers(init.headers).get("authorization");
    calls.push({ method: init.method ?? "GET", url, body: init.body, secret });
    return answers.shift()?.(init.body) ?? Response.json({ uploads: [] });
  });
});

/** The server answers with the id the page picked. */
const readUpload = (body: unknown) =>
  Response.json({ uploads: [{ ...ready, id: (body as FormData).get("id") }] });

const open = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TravellerProvider slug="ski-k3x9q" travellers={travellers}>
        <AddSomething slug="ski-k3x9q" />
      </TravellerProvider>
    </QueryClientProvider>,
  );

async function pasteText(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Add something" }));
  await user.click(screen.getByRole("radio", { name: "Text" }));
  await user.type(screen.getByLabelText(/Paste a message/), "Dinner Sunday");
  await user.click(screen.getByRole("button", { name: "Read it" }));
}

it("asks nothing of the server until this browser has uploaded", async () => {
  open();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(calls).toEqual([]);
});

it("reads, makes the uploader settle a duplicate, and adds what they edited", async () => {
  const user = userEvent.setup();
  open();
  answers = [readUpload];
  await pasteText(user);

  const dialog = await screen.findByRole("dialog", { name: "Is this right?" });
  expect(dialog).toHaveTextContent("Year taken from the trip dates");
  expect(dialog).toHaveTextContent("Dinner Sunday");
  expect((calls[0].body as FormData).get("travellerId")).toBe("t1");
  expect(calls[0].secret).toMatch(/^Bearer [\w-]{43}$/);

  const add = within(dialog).getByRole("button", { name: "Add to trip" });
  expect(add).toBeDisabled();
  await user.click(within(dialog).getByLabelText(/different, so add it too/));
  await user.click(within(dialog).getByRole("button", { name: "Edit" }));
  await user.clear(within(dialog).getByLabelText(/^Title/));
  await user.type(within(dialog).getByLabelText(/^Title/), "Late dinner");

  answers = [() => Response.json({ outcome: "confirmed" })];
  await user.click(add);
  expect(await screen.findByText("Added 1 item to the trip.")).toBeInTheDocument();
  expect(JSON.parse(String(calls.at(-1)!.body))).toMatchObject({
    entries: [{ item: { title: "Late dinner" }, notSameAs: ["i9"] }],
  });
  expect(refresh).toHaveBeenCalled();
});

it("asks who the uploader is before taking anything", async () => {
  localStorage.removeItem("celtivo-traveller:ski-k3x9q");
  const user = userEvent.setup();
  open();
  await user.click(await screen.findByRole("button", { name: "Just looking" }));
  await user.click(screen.getByRole("button", { name: "Add something" }));

  await user.click(await screen.findByRole("button", { name: "Kieran" }));
  expect(await screen.findByRole("dialog", { name: "Add something" })).toBeInTheDocument();
  expect(localStorage.getItem("celtivo-traveller:ski-k3x9q")).toBe("t1");
});

it("keeps the text for another try after a refusal", async () => {
  const user = userEvent.setup();
  open();
  answers = [() => Response.json({ error: "busy" }, { status: 503 })];
  await pasteText(user);
  expect(await screen.findByRole("dialog", { name: "We're busy right now" })).toBeInTheDocument();

  answers = [readUpload];
  await user.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByRole("dialog", { name: "Is this right?" });
  const posts = calls.filter((call) => call.method === "POST");
  const [first, second] = posts.map((call) => call.body as FormData);
  expect(second.get("text")).toBe("Dinner Sunday");
  expect(second.get("id")).not.toBe(first.get("id"));
});

it("offers a result left over from an earlier visit", async () => {
  localStorage.setItem("celtivo-uploads:ski-k3x9q", "s".repeat(43));
  answers = [() => Response.json({ uploads: [{ ...ready, kind: "images" }] })];
  const user = userEvent.setup();
  open();
  await user.click(await screen.findByRole("button", { name: "Check it" }));
  const dialog = await screen.findByRole("dialog", { name: "Is this right?" });
  expect(dialog).toHaveTextContent("Check the reference against your image");

  answers = [() => new Response(null, { status: 204 })];
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  await waitFor(() => expect(screen.queryByText(/waiting for you/)).not.toBeInTheDocument());
  expect(calls.at(-1)!.method).toBe("DELETE");
});
