import { describe, expect, it } from "vitest";

import type { SharedTripItem } from "@/features/trip-items/schema";
import { flight, going, item, leg, stay } from "@/features/trip-items/test-items";
import { NOTHING_KNOWN, whoOf, type KnownNames, type WhoIsOn } from "@/features/trip-items/who";
import { whoLabel } from "@/features/trip-items/who-words";

import { buildBoard, type Board, type BoardEntry } from "./board";
import { gapBefore } from "./words";

// A trip like the one this was designed for: two fly together, one flies an hour later, and they share a coach.
const travellers = going("Gwen", "Jimmy", "Kieran");
const all = ["Kieran Example", "Gwen Example", "James Example"];
const madrid = { timeZone: "Europe/Madrid" };
const bookings = [
  flight(
    "early",
    ["EXAMPLE/KIERAN MR", "EXAMPLE/GWEN MR"],
    [leg("LGW 2026-12-30T10:00", "BCN 2026-12-30T13:10", "FK100")],
  ),
  flight(
    "late",
    ["EXAMPLE/JAMES MR"],
    [leg("LGW 2026-12-30T10:55", "BCN 2026-12-30T14:05", "FK200")],
  ),
  item("coach", {
    ...madrid,
    category: "transport",
    kind: "coach",
    title: "Coach there",
    startsLocal: "2026-12-30T14:45",
    endsLocal: "2026-12-30T19:15",
    people: all,
  }),
  stay("house", {
    title: "House",
    startsLocal: "2026-12-30T15:00",
    endsLocal: "2027-01-05T10:00",
  }),
  item("skis", {
    ...madrid,
    kind: "ski hire",
    title: "Skis",
    startsLocal: "2026-12-31T08:00",
    endsLocal: "2027-01-04T17:00",
    people: ["Kieran Example"],
  }),
  item("back", {
    ...madrid,
    category: "transport",
    kind: "coach",
    title: "Coach back",
    startsLocal: "2027-01-05T13:00",
    endsLocal: "2027-01-05T17:30",
    people: all,
  }),
  flight("home", [], [leg("BCN 2027-01-05T19:45", "LGW 2027-01-05T21:10", "FK300")]),
];

const known: KnownNames = {
  ...NOTHING_KNOWN,
  said: [{ key: "james example", travellerId: "Jimmy" }],
};
const asItIs = (choices: Record<string, WhoIsOn> = {}, names = known): SharedTripItem[] =>
  bookings.map((booking) => {
    const on = choices[booking.id];
    return { ...booking, who: whoOf(booking, on && { on, version: 1 }, travellers, names) };
  });
const BEFORE = "2026-12-25T12:00";
const seenBy = (
  youId: string | null,
  { now = BEFORE, items = asItIs(), isJustYours = false } = {},
) => buildBoard(items, Date.parse(`${now}:00+01:00`), { travellers, youId, isJustYours });

const firstDay = ({ lead, restOfDay }: Board) => [lead!, ...restOfDay];
/** Other people's in brackets. */
const list = (entries: BoardEntry[]) =>
  entries.map(({ title, isOthers }) => (isOthers ? `(${title})` : title));

describe("an Andorra-like trip", () => {
  it("is filled in from the names that are clear, and asks about the rest", () => {
    const labels = (names: KnownNames) =>
      asItIs({}, names).map(({ who }) => whoLabel(who.on, travellers, "Kieran"));
    // Nobody has said who James is: his own flight has to be asked about, but the coach can only be all three.
    expect(labels(NOTHING_KNOWN)).toEqual([
      "You and Gwen",
      null,
      "Everyone",
      null,
      null,
      "Everyone",
      null,
    ]);
    expect(labels(known)[1]).toBe("Jimmy");
  });

  it("leads each person with their own flight, and measures their own gap", () => {
    for (const you of ["Kieran", "Gwen"]) {
      const day = firstDay(seenBy(you));
      expect(day[0].item.id).toBe("early");
      expect(list(day)).toEqual(["LGW to BCN", "(LGW to BCN)", "Coach there", "Check in to House"]);
      expect(day[1].item.id).toBe("late");
      expect(day.map(gapBefore)).toEqual([null, null, "1 h 35 min until the coach", null]);
    }

    const jimmys = firstDay(seenBy("Jimmy"));
    expect(jimmys.map((entry) => entry.item.id)).toEqual(["late", "early", "coach", "house"]);
    expect(jimmys.map(({ isOthers }) => isOthers)).toEqual([false, true, false, false]);
    expect(gapBefore(jimmys[2])).toBe("40 min until the coach");
    expect(jimmys[2].gap?.after).toBe("late-0");
  });

  it("isn't personal for someone just looking", () => {
    const board = seenBy(null);
    expect(firstDay(board).map(({ item }) => item.id)).toEqual(["early", "late", "coach", "house"]);
    expect([board.hasOthers, firstDay(board).some(({ isOthers }) => isOthers)]).toEqual([
      false,
      false,
    ]);
  });

  it("leaves other people's plans out of just mine", () => {
    const board = seenBy("Jimmy", { isJustYours: true });
    expect(firstDay(board).map(({ item }) => item.id)).toEqual(["late", "coach", "house"]);
    expect([board.hasOthers, board.items.map(({ id }) => id).includes("early")]).toEqual([
      true,
      false,
    ]);
    // Not said, so it could be theirs.
    expect(board.items.map(({ id }) => id)).toContain("skis");
  });

  it("checks each person in when they arrive", () => {
    for (const you of ["Kieran", "Jimmy"]) {
      expect(firstDay(seenBy(you)).at(-1)?.opensAt, you).toBe("15:00");
    }
    // Jimmy makes their own way there, and arrives later than the coach.
    const items = [
      ...asItIs({ coach: ["Gwen", "Kieran"] }),
      item("taxi", {
        ...madrid,
        category: "transport",
        kind: "taxi",
        title: "Taxi",
        startsLocal: "2026-12-30T16:00",
        endsLocal: "2026-12-30T21:00",
        who: { on: ["Jimmy"], isChosen: true, names: [], version: 1 },
      }),
    ];
    const checkInFor = (you: string | null) => {
      const entry = firstDay(seenBy(you, { items })).find(({ edge }) => edge === "start")!;
      return new Date(entry.start).toISOString().slice(11, 16);
    };
    expect(checkInFor("Kieran")).toBe("18:15");
    expect(checkInFor("Jimmy")).toBe("20:00");
    // Whoever is first can check in.
    expect(checkInFor(null)).toBe("14:00");
  });

  it("is on now only for those on it", () => {
    const now = "2026-12-30T11:30";
    const jimmys = seenBy("Jimmy", { now });
    expect([jimmys.lead?.item.id, jimmys.isLeadOn]).toEqual(["late", false]);
    expect(list(jimmys.restOfDay)[0]).toBe("(LGW to BCN)");
    const kierans = seenBy("Kieran", { now });
    expect([kierans.lead?.item.id, kierans.isLeadOn]).toEqual(["early", true]);
    expect(kierans.ongoing).toEqual([]);
  });

  it("knows when someone has nothing left but the group does", () => {
    const items = asItIs({
      house: "everyone",
      skis: ["Kieran"],
      back: ["Gwen", "Kieran"],
      home: ["Gwen", "Kieran"],
    });
    const board = seenBy("Jimmy", { now: "2027-01-05T12:00", items });
    expect([board.lead, board.freeDay, board.hasOthersAhead]).toEqual([null, null, true]);
    expect(list(board.days[0].entries)).toEqual(["(Coach back)", "(BCN to LGW)"]);
    expect(seenBy("Kieran", { now: "2027-01-05T12:00", items }).lead?.title).toBe("Coach back");
  });

  it("shows one card for a flight they booked separately", () => {
    const [early] = bookings;
    const own = { ...early, id: "own", people: ["Jimmy"] };
    const items = [...asItIs(), { ...own, who: whoOf(own, undefined, travellers, known) }];
    for (const you of ["Jimmy", "Kieran"]) {
      const { lead } = seenBy(you, { items });
      expect(lead?.bookings.map(({ id }) => id)).toEqual(["early", "own"]);
      expect(lead?.on).toBe("everyone");
    }
  });
});
