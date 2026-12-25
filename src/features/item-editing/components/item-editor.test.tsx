import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { TravellerProvider } from "@/features/travellers/components/traveller-provider";
import { TripBoard } from "@/features/trip-board/components/trip-board";
import { item, who } from "@/features/trip-items/test-items";
import { LiveTrip } from "@/features/trip-live/components/live-trip";

import type { EditView } from "../schema";
import { ItemEditor } from "./item-editor";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => {
  const router = { refresh };
  return { useRouter: () => router };
});

const slug = "ski-k3x9q";
const travellers = [{ id: "t1", name: "Sam", inboundAddress: "ski-sam-7hd2kq9x@x" }];
const dinner = item("i1", {
  category: "food",
  title: "Casa Falsa",
  startsLocal: "2027-06-13T20:30",
  timeZone: "Europe/Madrid",
  needsCheck: true,
});
const view: EditView = {
  version: 4,
  item: {
    category: "food",
    kind: "dinner",
    title: "Casa Falsa",
    provider: "",
    reference: null,
    startsLocal: "2027-06-13T20:30",
    endsLocal: null,
    timeZone: "Europe/Madrid",
    endTimeZone: null,
    location: "",
    endLocation: "",
    people: [],
    details: [],
    privateDetails: [],
    price: "",
    summary: "",
  },
  kept: { reference: true, price: false, privateDetails: [] },
  issues: ["ends before it starts"],
  who: who([]),
};

type Call = { method: string; url: string; body: Record<string, unknown> };
let calls: Call[];
let answers: Response[];
let fingerprint: string;

beforeEach(() => {
  localStorage.setItem(`celtivo-traveller:${slug}`, "t1");
  refresh.mockClear();
  calls = [];
  answers = [];
  fingerprint = "a";
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (url.endsWith("/status")) return Response.json({ fingerprint, reading: 0 });
    if (!init.method) return Response.json(view);
    calls.push({ method: init.method, url, body: JSON.parse(String(init.body)) });
    return answers.shift()!;
  });
});

const page = (items = [dinner]) => (
  <QueryClientProvider client={new QueryClient()}>
    <LiveTrip slug={slug} rendered={{ fingerprint: "a", reading: 0 }}>
      <TravellerProvider slug={slug} travellers={travellers}>
        <ItemEditor>
          <TripBoard items={items} now={Date.parse("2027-06-12T12:00:00Z")} />
        </ItemEditor>
      </TravellerProvider>
    </LiveTrip>
  </QueryClientProvider>
);

async function openForm(user: ReturnType<typeof userEvent.setup>) {
  // The one beside "Check this".
  const [button] = await screen.findAllByRole("button", { name: "Edit Casa Falsa" });
  await user.click(button);
  const dialog = await screen.findByRole("dialog", { name: "Edit" });
  await within(dialog).findByLabelText(/^Title/);
  return within(dialog);
}

it("isn't offered to someone who is just looking", async () => {
  localStorage.clear();
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByRole("button", { name: "Just looking" }));
  expect(screen.queryByRole("button", { name: /^Edit/, hidden: true })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Looks right/ })).not.toBeInTheDocument();
  expect(screen.getByText("Check this")).toBeInTheDocument();
});

it("saves an edit with a hidden reference left as it is, and holds the page meanwhile", async () => {
  const user = userEvent.setup();
  render(page());
  const form = await openForm(user);
  expect(form.getByText("Ends before it starts.")).toBeInTheDocument();
  await user.clear(form.getByLabelText(/^Title/));
  await user.type(form.getByLabelText(/^Title/), "Late dinner");

  fingerprint = "b";
  window.dispatchEvent(new Event("visibilitychange"));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(refresh).not.toHaveBeenCalled();

  answers = [Response.json({ outcome: "saved", isTextHidden: false })];
  await user.click(form.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Saved.")).toBeInTheDocument();
  expect(calls[0]).toMatchObject({
    method: "PATCH",
    url: `/api/trips/${slug}/items/i1`,
    body: {
      travellerId: "t1",
      version: 4,
      item: { title: "Late dinner" },
      kept: { reference: true },
    },
  });
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
});

it("replaces a hidden reference, or goes back to keeping it", async () => {
  const user = userEvent.setup();
  render(page());
  const form = await openForm(user);
  await user.click(form.getByRole("button", { name: "Change booking reference" }));
  expect(form.getByLabelText(/^Booking reference/)).toHaveFocus();
  await user.click(form.getByRole("button", { name: "Keep the hidden booking reference" }));
  await user.click(form.getByRole("button", { name: "Change booking reference" }));
  await user.type(form.getByLabelText(/^Booking reference/), "NEW9876");
  answers = [Response.json({ outcome: "saved", isTextHidden: true })];
  await user.click(form.getByRole("button", { name: "Save" }));
  expect(await screen.findByText(/shows as \[hidden\]/)).toBeInTheDocument();
  expect(calls[0].body).toMatchObject({
    item: { reference: "NEW9876" },
    kept: { reference: false },
  });
});

it("says when someone else saved first, and saves on top once they've seen it", async () => {
  const user = userEvent.setup();
  render(page());
  const form = await openForm(user);
  await user.type(form.getByLabelText(/^Title/), " late");
  const latest = { ...view, version: 5, item: { ...view.item, summary: "Table for 4" } };
  answers = [
    Response.json({ outcome: "changed", latest }, { status: 409 }),
    Response.json({ outcome: "saved", isTextHidden: false }),
  ];
  await user.click(form.getByRole("button", { name: "Save" }));
  expect(await form.findByText(/Someone else changed this/)).toBeInTheDocument();
  expect(form.getByLabelText(/^Title/)).toHaveValue("Casa Falsa late");
  expect(form.getByLabelText(/^Summary/)).toHaveValue("Table for 4");
  await user.click(form.getByRole("button", { name: "Save" }));
  await screen.findByText("Saved.");
  expect(calls[1].body).toMatchObject({ version: 5, item: { title: "Casa Falsa late" } });
});

it("asks before dropping changes, without a browser dialog", async () => {
  const user = userEvent.setup();
  render(page());
  const form = await openForm(user);
  await user.type(form.getByLabelText(/^Title/), "!");
  await user.keyboard("{Escape}");
  await user.click(form.getByRole("button", { name: "Keep editing" }));
  expect(form.getByLabelText(/^Title/)).toHaveValue("Casa Falsa!");
  await user.click(form.getByRole("button", { name: "Close" }));
  await user.click(form.getByRole("button", { name: "Discard changes" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(calls).toEqual([]);
});

it("deletes, and undoes it", async () => {
  const user = userEvent.setup();
  render(page());
  const form = await openForm(user);
  answers = [Response.json({ outcome: "deleted" }), Response.json({ outcome: "restored" })];
  await user.click(form.getByRole("button", { name: "Delete" }));
  const undo = await screen.findByRole("button", { name: "Undo deleting Casa Falsa" });
  await waitFor(() => expect(undo).toHaveFocus());
  await user.click(undo);
  expect(await screen.findByText("Put back Casa Falsa.")).toBeInTheDocument();
  expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
    `DELETE /api/trips/${slug}/items/i1`,
    `POST /api/trips/${slug}/items/i1/restore`,
  ]);
});

const coach = item("i2", {
  category: "transport",
  kind: "coach",
  title: "Coach",
  startsLocal: "2027-06-13T10:00",
  timeZone: "Europe/Madrid",
  version: 2,
  needsCheck: true,
  duplicateNote: "Same booking as another item, but on a different date",
  duplicate: { id: "i3", version: 5 },
});
const coachLater = {
  ...coach,
  id: "i3",
  title: "Later coach",
  startsLocal: "2027-06-15T10:00",
  version: 5,
  duplicate: { id: "i2", version: 2 },
};

it("accepts a possible duplicate for both items, and carries on from the same card", async () => {
  const user = userEvent.setup();
  render(page([coach, coachLater, dinner]));
  answers = [Response.json({ outcome: "accepted" })];
  await user.click(await screen.findByRole("button", { name: "Looks right: Coach" }));
  expect(await screen.findByText("Marked Coach as right, and the item it matched.")).toBeVisible();
  expect(calls).toEqual([
    {
      method: "POST",
      url: `/api/trips/${slug}/items/i2/accept`,
      body: { travellerId: "t1", version: 2, other: { id: "i3", version: 5 } },
    },
  ]);
  // Only the dinner still has its mark, before the page has even caught up.
  expect(screen.getAllByText("Check this")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Edit Coach" })).toHaveFocus();
  expect(screen.queryByRole("button", { name: "Looks right: Later coach" })).toBeNull();
});

it("leaves the mark when it wasn't accepted, and says why", async () => {
  const user = userEvent.setup();
  render(page());
  const press = async () =>
    user.click(await screen.findByRole("button", { name: "Looks right: Casa Falsa" }));
  answers = [
    Response.json({ outcome: "changed" }, { status: 409 }),
    Response.json(
      { outcome: "check-fields", problems: ["ends before it starts"] },
      { status: 422 },
    ),
    new Response("oops", { status: 502 }),
  ];
  await press();
  expect(await screen.findByText(/Casa Falsa has just changed/)).toBeVisible();
  expect(calls[0].body).toEqual({ travellerId: "t1", version: 0, other: null });
  await press();
  expect(await screen.findByText(/put this right first. Ends before it starts\./)).toBeVisible();
  await press();
  expect(await screen.findByText(/didn't get through/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Looks right: Casa Falsa" })).toHaveFocus();
});
