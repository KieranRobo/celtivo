import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTripDraft } from "../draft-store";
import { CreateTripForm } from "./create-trip-form";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

function renderForm() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CreateTripForm />
    </QueryClientProvider>,
  );
}

describe("CreateTripForm", () => {
  beforeEach(() => {
    useTripDraft.getState().reset();
    push.mockClear();
    window.history.replaceState(null, "", "/trips/new");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("carries over the name typed on the landing page", () => {
    useTripDraft.getState().setName("Ski Trip 2027");
    renderForm();

    expect(screen.getByLabelText("Trip name")).toHaveValue("Ski Trip 2027");
  });

  it("asks for the trip's name and yours before going on", async () => {
    renderForm();

    await userEvent.click(screen.getByRole("button", { name: "Next" }));

    const alerts = await screen.findAllByRole("alert");
    expect(alerts.map((alert) => alert.textContent)).toEqual([
      "Give the trip a name",
      "Enter a name",
    ]);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("What's the trip called?");
  });

  it("creates the trip and opens its dashboard", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        id: "1",
        slug: "lisbon-k3x9q",
        name: "Lisbon",
        yourId: "t1",
        createdAt: "2026-10-29T12:00:00.000Z",
        url: "https://celtivo.com/trip/lisbon-k3x9q",
        inviteUrl: "https://celtivo.com/join/lisbon-k3x9q",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderForm();

    await answerFirst("Lisbon", "Kieran");
    // The next box is ready to type in, and Enter moves on.
    expect(await screen.findByLabelText("Where")).toHaveFocus();
    await userEvent.keyboard("Portugal{Enter}");
    // One added with Enter, a pasted pair, and one left in the box.
    const others = await screen.findByLabelText("Names");
    await userEvent.type(others, "Sam{Enter}");
    await userEvent.type(others, "Aoife, Jack{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Remove Jack" }));
    await userEvent.type(others, "Priya");
    expect(fetchMock).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Create this trip" }));

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/trip/lisbon-k3x9q"));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      name: "Lisbon",
      destination: "Portugal",
      you: "Kieran",
      others: ["Sam", "Aoife", "Priya"],
    });
    expect(localStorage.getItem("celtivo-traveller:lisbon-k3x9q")).toBe("t1");
  });

  it("keeps the answers when going back a step", async () => {
    renderForm();
    await answerFirst("Lisbon", "Kieran");

    await userEvent.type(await screen.findByLabelText("Where"), "Portugal");
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByLabelText("Trip name")).toHaveValue("Lisbon");
    expect(screen.getByLabelText("Your name")).toHaveValue("Kieran");

    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByLabelText("Where")).toHaveValue("Portugal");
  });

  it("won't take the same name twice", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderForm();

    await answerFirst("Lisbon", "Sam");
    await userEvent.click(await screen.findByRole("button", { name: "Next" }));
    await userEvent.type(await screen.findByLabelText("Names"), "sam");
    await userEvent.click(screen.getByRole("button", { name: "Create this trip" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("sam is there twice");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says when the trip couldn't be created, and lets them try again", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    renderForm();

    await answerFirst("Lisbon", "Sam");
    await screen.findByLabelText("Where");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByLabelText("Names");
    await userEvent.click(screen.getByRole("button", { name: "Create this trip" }));

    expect(await screen.findByText(/Couldn't create the trip/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create this trip" })).toBeEnabled();
  });
});

async function answerFirst(tripName: string, yourName: string) {
  await userEvent.type(screen.getByLabelText("Trip name"), tripName);
  await userEvent.type(screen.getByLabelText("Your name"), yourName);
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
}
