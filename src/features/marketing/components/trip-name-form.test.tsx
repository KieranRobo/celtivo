import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useTripDraft } from "@/features/trips/draft-store";

import { TripNameForm } from "./trip-name-form";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

describe("TripNameForm", () => {
  beforeEach(() => {
    useTripDraft.getState().reset();
    push.mockClear();
  });

  it("keeps the name for the create-trip screen, and opens it", async () => {
    render(<TripNameForm label="Trip name" />);

    await userEvent.type(screen.getByLabelText("Trip name"), "Hen do{Enter}");

    expect(useTripDraft.getState().name).toBe("Hen do");
    expect(push).toHaveBeenCalledWith("/trips/new");
  });
});
