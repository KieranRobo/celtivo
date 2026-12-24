import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Traveller } from "../schema";
import { TravellerList } from "./traveller-list";
import { TravellerProvider } from "./traveller-provider";
import { YouLine } from "./you-line";
import { YourAddress } from "./your-address";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const KEY = "celtivo-traveller:ski-k3x9q";
const person = (id: string, name: string): Traveller => ({
  id,
  name,
  inboundAddress: `ski-${name.toLowerCase()}-${id}@celtivo.space`,
});
const group = [person("t1", "Kieran"), person("t2", "Sam")];

const page = (travellers: Traveller[]) => (
  <QueryClientProvider client={new QueryClient()}>
    <TravellerProvider slug="ski-k3x9q" travellers={travellers}>
      <YouLine />
      <TravellerList />
      <YourAddress />
    </TravellerProvider>
  </QueryClientProvider>
);

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

it("asks a new visitor who they are, and remembers it", async () => {
  const user = userEvent.setup();
  const { unmount } = render(page(group));
  await user.click(await screen.findByRole("button", { name: "Sam" }));

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByText("You're", { exact: false })).toHaveTextContent("You're Sam");
  expect(screen.getByText("ski-sam-t2@celtivo.space")).toBeInTheDocument();

  unmount();
  render(page(group));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByText("ski-sam-t2@celtivo.space")).toBeInTheDocument();
});

it("asks again when the person saved is no longer on the trip", async () => {
  localStorage.setItem(KEY, "gone");
  render(page(group));
  expect(await screen.findByRole("dialog", { name: "Who are you?" })).toBeInTheDocument();
});

it("lets someone who isn't listed add themselves", async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json(person("t3", "Aoife")));
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  render(page(group));
  await user.type(await screen.findByLabelText(/Not on the list/), "Aoife");
  await user.click(screen.getByRole("button", { name: "That's me" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByText("ski-aoife-t3@celtivo.space")).toBeInTheDocument();
  expect(localStorage.getItem(KEY)).toBe("t3");
});

it("says why a name was refused", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ error: "name-taken" }, { status: 409 }));
  const user = userEvent.setup();
  render(page(group));
  await user.type(await screen.findByLabelText(/Not on the list/), "sam");
  await user.click(screen.getByRole("button", { name: "That's me" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("already on the list");
});

it("removes someone only after a second tap", async () => {
  localStorage.setItem(KEY, "t1");
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  render(page(group));
  await user.click(screen.getByRole("button", { name: "Edit" }));
  await user.click(screen.getByRole("button", { name: "Remove Sam" }));
  expect(fetchMock).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Yes, remove" }));
  await waitFor(() => expect(screen.queryByLabelText("Name of Sam")).not.toBeInTheDocument());
  expect(fetchMock.mock.calls[0]).toMatchObject([
    "/api/trips/ski-k3x9q/travellers/t2",
    { method: "DELETE" },
  ]);
});
