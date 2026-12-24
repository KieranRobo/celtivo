import { describe, expect, it } from "vitest";

import { hider } from "@/features/trip-items/secrets";

import { checkPlan } from "./check";
import type { Block } from "./schema";
import { flight, item, leg, stay } from "@/features/trip-items/test-items";

const items = [
  flight("f", ["Sam"], [leg("LGW 2027-06-11T07:10", "AGP 2027-06-11T11:00")]),
  stay("s", { location: "Calle Ejemplo 12, 29001 Málaga" }),
  item("k", { details: [{ label: "Bring", value: "Towel" }], location: "Playa de la Malagueta" }),
];
const hide = hider({ references: ["BO8I1Q"], privateValues: ["7714"] });
const check = (blocks: Block[], headline = "All booked") =>
  checkPlan({ headline, blocks }, items, hide);
const note = (text: string) => {
  const [block] = check([{ type: "stay", itemId: "s", note: text }]).plan.blocks;
  return block.type === "stay" ? block.note : undefined;
};

describe("checkPlan", () => {
  it("drops blocks pointing at unknown items or the wrong category", () => {
    const { plan, issues } = check([
      { type: "arrivals", itemIds: ["f", "k", "nope", "f"] },
      { type: "arrivals", itemIds: ["s"] },
      { type: "stay", itemId: "k", note: null },
      { type: "card", itemId: "nope", detailLabels: [], note: null },
      { type: "timeline", title: "Later", itemIds: ["nope"] },
      { type: "alert", text: "These two overlap.", itemIds: ["k", "nope"] },
      { type: "alert", text: "Something is wrong.", itemIds: [] },
    ]);
    expect(plan.blocks).toEqual([{ type: "arrivals", itemIds: ["f"] }]);
    expect(issues).toContain("unknown item in card");
    expect(issues).toContain("activity item in stay");
  });

  it("removes text with a clock time and keeps the block", () => {
    for (const time of [
      "at 15:00",
      "by 7.30pm",
      "around 9 pm",
      "at 5p.m.",
      "nine o'clock",
      "at noon",
    ]) {
      expect(note(`Check in ${time}`), time).toBeNull();
    }
    expect(note("Check-in is a few hours after landing")).toBe(
      "Check-in is a few hours after landing",
    );
    expect(note("Free cancellation until 8 June 2027, for 2 adults")).toContain("8 June");
  });

  it("removes text with any other fact that belongs to the database, or a private value", () => {
    expect(note("Sam is on U2 8601")).toBeNull();
    expect(note("It's at Calle Ejemplo 12, 29001 Málaga")).toBeNull();
    expect(note("Another €40 is due on arrival")).toBeNull();
    expect(note("Quote BO8I1Q at the desk")).toBeNull();
    expect(note("The code is 7714")).toBeNull();
    // A place with no number in it is a name, not an address.
    expect(note("It's a walk from Playa de la Malagueta")).not.toBeNull();
  });

  it("removes text that counts from today", () => {
    for (const text of [
      "Six weeks to go",
      "You land in two days",
      "Tomorrow is busy",
      "3 days away",
    ]) {
      expect(
        check([{ type: "stay", itemId: "s", note: null }], text).plan.headline,
        text,
      ).toBeNull();
    }
    expect(note("Free cancellation ends three days before check-in")).not.toBeNull();
  });

  it("keeps only labels the item has, and replaces a title it can't use", () => {
    const { plan } = check([
      { type: "card", itemId: "k", detailLabels: ["Bring", "Made up", "Bring"], note: " " },
      { type: "timeline", title: "From 9am", itemIds: ["s"] },
      {
        type: "checklist",
        title: "Before 10:00",
        entries: [
          { text: "Towel", itemIds: ["k"] },
          { text: "Be there at 19:45", itemIds: ["k"] },
          { text: "Something", itemIds: ["nope"] },
        ],
      },
    ]);
    expect(plan.blocks).toEqual([
      { type: "card", itemId: "k", detailLabels: ["Bring"], note: null },
      { type: "timeline", title: "Plans", itemIds: ["s"] },
      { type: "checklist", title: "Don't forget", entries: [{ text: "Towel", itemIds: ["k"] }] },
    ]);
  });

  it("reports items that no block shows, though an alert mentions them", () => {
    const { leftOut } = check([
      { type: "arrivals", itemIds: ["f"] },
      { type: "alert", text: "These overlap.", itemIds: ["s", "k"] },
    ]);
    expect(leftOut).toEqual(["s", "k"]);
  });
});
