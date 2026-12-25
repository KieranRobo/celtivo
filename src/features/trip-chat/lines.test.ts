import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ReviewItem } from "@/features/extraction/items/schema";
import type { EditView, ItemEdit } from "@/features/item-editing/schema";
import { flight, going, item, leg, who } from "@/features/trip-items/test-items";

import { editChanges, itemLine, reviewLine, whenText } from "./lines";

beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-20T12:00:00Z") }));
afterEach(() => void vi.useRealTimers());

describe("an item in a few words", () => {
  it("says when, where and who for", () => {
    const skiing = item("Skiing", {
      startsLocal: "2026-12-31",
      endsLocal: "2027-01-04",
      location: "Vallnova",
      people: ["Maya", "Jonah"],
    });
    expect(itemLine(skiing)).toEqual({
      id: "Skiing",
      category: "activity",
      title: "Skiing",
      lines: ["Thu 31 Dec to Mon 4 Jan", "Vallnova", "Maya, Jonah"],
    });
    const lines = (startsLocal: string | null, endsLocal: string | null) =>
      itemLine(item("x", { startsLocal, endsLocal })).lines[0];
    expect(lines("2027-01-02T20:30", "2027-01-02T22:30")).toBe("Sat 2 Jan, 20:30 to 22:30");
    expect(lines("2027-01-02T20:30", null)).toBe("Sat 2 Jan, 20:30");
    expect(lines(null, "2027-01-02")).toBe("Until Sat 2 Jan");
    expect(lines(null, null)).toBe("No date yet");
  });

  it("says who it's for once that's known, to whoever is asking", () => {
    const asking = { travellers: going("Jonah", "Maya", "Priya"), youId: "Maya" };
    const dinner = item("Dinner", { people: ["Maya Example"], who: who(["Jonah", "Maya"]) });
    expect(itemLine(dinner, asking).lines.at(-1)).toBe("You and Jonah");
    expect(itemLine({ ...dinner, who: who([]) }, asking).lines.at(-1)).toBe("Maya Example");
    expect(editChanges(view, { ...view, who: { on: "everyone", version: 0 } }, asking)).toEqual([
      { name: "who it's for", from: "", to: "Everyone" },
    ]);
  });

  it("gives each leg of a flight a line", () => {
    const home = flight("home", [], [leg("BCN 2027-01-05T20:40", "LGW 2027-01-05T22:05", "FK1")]);
    expect(itemLine(home).lines).toEqual(["BCN to LGW · Tue 5 Jan, 20:40 to 22:05 · FK1"]);
  });

  it("gives the year of a date that isn't close, so that a wrong one shows", () => {
    expect(whenText("2025-12-31T10:00")).toBe("Wed 31 Dec 2025, 10:00");
    expect(whenText("2027-12-31")).toBe("Fri 31 Dec 2027");
  });
});

const stored: ReviewItem = {
  category: "transport",
  kind: "coach",
  title: "Coach",
  provider: "",
  reference: null,
  startsLocal: "2026-12-30T14:10",
  endsLocal: null,
  timeZone: "Europe/Madrid",
  endTimeZone: null,
  location: "Airport",
  endLocation: "",
  people: [],
  details: [{ label: "Bags", value: "1" }],
  privateDetails: [],
  price: "",
  summary: "",
};
const view: EditView = {
  version: 0,
  item: stored,
  kept: { reference: true, price: false, privateDetails: [] },
  issues: [],
  who: who([]),
};
const changes = (item: Partial<typeof stored>, kept: Partial<ItemEdit["kept"]> = {}) =>
  editChanges(view, {
    version: 0,
    item: { ...stored, ...item } as ReviewItem,
    kept: { ...view.kept, ...kept },
  });

describe("what an edit would change", () => {
  it("names every field that differs, before and after", () => {
    const edit = {
      startsLocal: "2026-12-30T15:10",
      location: "Terminal 1",
      details: [
        { label: "Bags", value: "2" },
        { label: "Stop", value: "5" },
      ],
      timeZone: "Europe/Paris",
    };
    expect(changes(edit)).toEqual(
      expect.arrayContaining([
        { name: "start", from: "Wed 30 Dec, 14:10", to: "Wed 30 Dec, 15:10" },
        { name: "leaves from", from: "Airport", to: "Terminal 1" },
        { name: "details", from: "Bags: 1", to: "Bags: 2 · Stop: 5" },
        { name: "time zone", from: "Europe/Madrid", to: "Europe/Paris" },
      ]),
    );
    expect(changes(edit)).toHaveLength(4);
  });

  it("says a private value is there without knowing it, also when it's cleared", () => {
    const from = "saved, and hidden";
    expect(changes({ reference: "NEW1" } as object, { reference: false })).toEqual([
      { name: "booking reference", from, to: "NEW1" },
    ]);
    expect(changes({}, { reference: false })).toEqual([
      { name: "booking reference", from, to: "" },
    ]);
  });

  it("shows the legs of a flight that differ", () => {
    const end = (airport: string, localTime: string) => ({ airport, localTime, timeZone: null });
    const legs = (time: string): ReviewItem => ({
      category: "flight",
      provider: "Fake Air",
      reference: null,
      people: [],
      details: [],
      price: "",
      segments: [
        {
          airline: "",
          flightNumber: "FK1",
          departure: end("BCN", time),
          arrival: end("LGW", "2027-01-05T22:05"),
        },
      ],
    });
    const kept = { reference: false, price: false, privateDetails: [] };
    expect(
      editChanges(
        { version: 0, issues: [], kept, who: who([]), item: legs("2027-01-05T20:40") },
        { version: 0, kept, item: legs("2027-01-05T21:55") },
      ),
    ).toEqual([
      {
        name: "flight",
        from: "FK1 · BCN Tue 5 Jan, 20:40 to LGW Tue 5 Jan, 22:05",
        to: "FK1 · BCN Tue 5 Jan, 21:55 to LGW Tue 5 Jan, 22:05",
      },
    ]);
    expect(reviewLine("x", legs("2027-01-05T20:40")).title).toBe("Fake Air flight");
  });
});
