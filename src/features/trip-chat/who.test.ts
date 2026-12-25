import { describe, expect, it } from "vitest";

import { going } from "@/features/trip-items/test-items";
import { NOTHING_KNOWN } from "@/features/trip-items/who";

import { whoSaid } from "./who";

const travellers = going("Gwen", "Jimmy", "Kieran");
const known = { ...NOTHING_KNOWN, said: [{ key: "james example", travellerId: "Jimmy" }] };
const said = (message: string, ...people: string[]) =>
  whoSaid(people, message, { travellers, known });

describe("who a plan told to the chat is for", () => {
  it("takes we for everyone", () => {
    for (const message of [
      "We will be ski/snowboarding from 31st Dec - 4th Jan",
      "we're having dinner at 8",
      "I've booked us a table for 8",
      "our transfer is at 9",
      "Let\u2019s go to the museum on Friday",
      "everyone is going to the party",
    ]) {
      expect(said(message), message).toBe("everyone");
    }
  });

  it("takes names for those people, one included", () => {
    expect(said("I'm getting a massage at 3", "Kieran")).toEqual(["Kieran"]);
    expect(said("Gwen has a massage", "Gwen")).toEqual(["Gwen"]);
    expect(said("we've got lunch, me and Gwen", "Kieran", "Gwen")).toEqual(["Gwen", "Kieran"]);
    expect(said("James has a lesson", "James")).toEqual(["Jimmy"]);
    expect(said("all three of them", "Kieran", "Gwen", "Jimmy")).toBe("everyone");
  });

  it("leaves it unsaid when nobody said, or it can't tell", () => {
    for (const message of [
      "add dinner at Casa Falsa at 8",
      "there's a flight to the US on the 3rd",
      "we're all skiing except Jimmy",
      "two of us are skiing on Friday",
      `Dinner on Friday. ${"We look forward to welcoming you. ".repeat(15)}`,
    ]) {
      expect(said(message), message).toBeNull();
    }
    expect(said("Robin has a massage", "Robin")).toBeNull();
    expect(said("me and Robin are having lunch", "Kieran", "Robin")).toBeNull();
  });
});
