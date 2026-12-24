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
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("carries over the name typed on the landing page", () => {
    useTripDraft.getState().setName("Ski Trip 2027");
    renderForm();

    expect(screen.getByLabelText("Trip name")).toHaveValue("Ski Trip 2027");
    expect(screen.getByRole("button", { name: "Create Ski Trip 2027" })).toBeInTheDocument();
    expect(screen.getByText("celtivo.com/join/ski-trip-2027")).toBeInTheDocument();
  });

  it("asks for the trip's name and yours before creating", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderForm();

    await userEvent.click(screen.getByRole("button", { name: /^Create/ }));

    const alerts = await screen.findAllByRole("alert");
    expect(alerts.map((alert) => alert.textContent)).toEqual([
      "Give the trip a name",
      "Enter a name",
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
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

    await userEvent.type(screen.getByLabelText("Trip name"), "Lisbon");
    await userEvent.type(screen.getByLabelText("Your name"), "Kieran");
    // One added with Enter, a pasted pair, and one left in the box.
    const others = screen.getByLabelText(/^Who else is going/);
    await userEvent.type(others, "Sam{Enter}");
    await userEvent.type(others, "Aoife, Jack{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Remove Jack" }));
    await userEvent.type(others, "Priya");
    await userEvent.click(screen.getByRole("button", { name: "Create Lisbon" }));

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/trip/lisbon-k3x9q"));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      name: "Lisbon",
      you: "Kieran",
      others: ["Sam", "Aoife", "Priya"],
    });
    expect(localStorage.getItem("celtivo-traveller:lisbon-k3x9q")).toBe("t1");
  });

  it("won't take the same name twice", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderForm();

    await userEvent.type(screen.getByLabelText("Trip name"), "Lisbon");
    await userEvent.type(screen.getByLabelText("Your name"), "Sam");
    await userEvent.type(screen.getByLabelText(/^Who else is going/), "sam");
    await userEvent.click(screen.getByRole("button", { name: "Create Lisbon" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("sam is there twice");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
