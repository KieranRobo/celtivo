import { describe, expect, it } from "vitest";

import type { Block } from "./schema";
import { flight, item, leg, stay } from "@/features/trip-items/test-items";
import { buildView } from "./view";

const hotel = stay("s", { title: "Hotel Sol" });
const kayak = item("k", { title: "Kayak" });
const dinner = item("d", { title: "Dinner" });
const blocks: Block[] = [
  { type: "alert", text: "Kayak and dinner overlap.", itemIds: ["k", "d"] },
  { type: "stay", itemId: "s", note: "The kayak is a short walk away" },
  { type: "timeline", title: "Saturday", itemIds: ["k", "d"] },
  {
    type: "checklist",
    title: "To bring",
    entries: [
      { text: "Towel", itemIds: ["k"] },
      { text: "Appetite", itemIds: ["d"] },
      { text: "Sun cream", itemIds: [] },
    ],
  },
];
const hashes = { s: "1", k: "1", d: "1" };
const saved = { plan: { headline: "All booked", blocks }, itemHashes: hashes };
const same = (text: string) => text;

describe("buildView", () => {
  it("shows the plan with the items' current facts", () => {
    const view = buildView(saved, [hotel, kayak, dinner], hashes, same);
    expect(view.headline).toBe("All booked");
    expect(view.blocks.map((block) => block.type)).toEqual([
      "alert",
      "stay",
      "timeline",
      "checklist",
    ]);
  });

  it("shows a changed item's new facts and hides whatever was said about it", () => {
    const moved = { ...kayak, title: "Kayak, new time" };
    const view = buildView(saved, [hotel, moved, dinner], { ...hashes, k: "2" }, same);
    expect(view.headline).toBeNull();
    expect(view.blocks).toEqual([
      // The hotel hasn't changed, but its note is about the kayak.
      { type: "stay", item: hotel, note: null },
      { type: "timeline", title: "Plans", items: [moved, dinner] },
      { type: "checklist", title: "Don't forget", entries: ["Appetite"] },
    ]);
  });

  it("leaves out an item that has gone, and what was said about it", () => {
    const { s, d } = hashes;
    const view = buildView(saved, [hotel, dinner], { s, d }, same);
    expect(view.blocks).toEqual([
      { type: "stay", item: hotel, note: null },
      { type: "timeline", title: "Plans", items: [dinner] },
      { type: "checklist", title: "Don't forget", entries: ["Appetite"] },
    ]);
  });

  it("shows a new item at once, and keeps every note but the headline", () => {
    const taxi = item("t", { title: "Taxi" });
    const view = buildView(saved, [hotel, kayak, dinner, taxi], { ...hashes, t: "1" }, same);
    // "Still to book" may be what was just added.
    expect(view.headline).toBeNull();
    expect(view.blocks).toHaveLength(5);
    expect(view.blocks[1]).toHaveProperty("note", "The kayak is a short walk away");
    expect(view.blocks.at(-1)).toEqual({
      type: "timeline",
      title: "Also on this trip",
      items: [taxi],
    });
  });

  it("hides a private value that arrived after the plan was made", () => {
    const hide = (text: string) => text.replace("short walk", "[hidden]");
    const view = buildView(saved, [hotel, kayak, dinner], hashes, hide);
    expect(view.blocks[1]).toHaveProperty("note", "The kayak is a [hidden] away");
  });

  it("finds missing return flights itself", () => {
    const there = flight("f", ["DOYLE/JACK MR"], [leg("LGW 2027-06-11", "AGP 2027-06-11")]);
    expect(buildView(saved, [there], { f: "1" }, same).gaps).toEqual([
      "Jack Doyle has no return flight yet",
    ]);
  });
});
