import { describe, expect, it } from "vitest";

import { bookingNameKey } from "./people";
import { going, who } from "./test-items";
import {
  NOTHING_KNOWN,
  shareOut,
  SOMEONE_ELSE,
  toggleWho,
  whoOf,
  whoTogether,
  type KnownNames,
  type WhoIsOn,
} from "./who";
import { inSentence, whoLabel } from "./who-words";

const three = going("Gwen", "Jimmy", "Kieran");
const said = (name: string, travellerId: string | null): KnownNames => ({
  ...NOTHING_KNOWN,
  said: [{ key: bookingNameKey(name), travellerId }],
});
const read = (
  category: "flight" | "transport" | "stay",
  people: string[],
  { travellers = three, known = NOTHING_KNOWN } = {},
) => whoOf({ category, people }, undefined, travellers, known);

describe("what a booking's names settle", () => {
  it("puts a flight down to the people it names", () => {
    expect(read("flight", ["EXAMPLE/KIERAN MR", "EXAMPLE/GWEN MR"]).on).toEqual(["Gwen", "Kieran"]);
    expect(read("flight", ["Kieran"]).on).toEqual(["Kieran"]);
  });

  it("asks when a flight names someone we can't place, but keeps those we can", () => {
    const { on, names } = read("flight", ["Kieran Example", "EXAMPLE/JAMES MR"]);
    expect(on).toEqual([]);
    expect(names).toEqual([
      { name: "Kieran Example", is: "Kieran", isRemembered: false },
      { name: "James Example", is: null, isRemembered: false },
    ]);
  });

  it("only takes one name on anything else as a suggestion", () => {
    const hire = read("transport", ["Kieran Example"]);
    expect([hire.on, hire.names[0].is]).toEqual([[], "Kieran"]);
    expect(read("transport", ["Kieran", "Gwen"]).on).toEqual(["Gwen", "Kieran"]);
  });

  it("is everyone's when it names as many as are going, whatever they're called", () => {
    const coach = ["Kieran Example", "Gwen Example", "James Example"];
    expect(read("transport", coach).on).toBe("everyone");
    // Someone joins, and three names are no longer the whole group.
    const travellers = going("Gwen", "Jimmy", "Kieran", "Priya");
    expect(read("transport", coach, { travellers }).on).toEqual([]);
    expect(read("transport", ["James Example"], { travellers: going("Kieran") }).on).toEqual([]);
  });

  it("isn't said when nobody is named", () => {
    expect(read("flight", [])).toEqual(who([]));
    expect(read("stay", [])).toEqual(who([]));
  });

  it("doesn't take two people for one", () => {
    expect(read("flight", ["Kieran Example", "Kieran Other"]).names.map(({ is }) => is)).toEqual([
      null,
      null,
    ]);
  });
});

describe("names someone has placed", () => {
  it("knows the same name again, however it's written", () => {
    const known = said("James Example", "Jimmy");
    for (const james of ["EXAMPLE/JAMES MR", "James Alan Example", "James"]) {
      expect(read("flight", ["Kieran", james], { known }).on, james).toEqual(["Jimmy", "Kieran"]);
    }
    expect(read("flight", ["James Other"], { known }).on).toEqual([]);
  });

  it("leaves out someone who isn't on the trip's list", () => {
    const known = said("James Example", null);
    const { on, names } = read("flight", ["Kieran", "James Example"], { known });
    expect([on, names[1].is]).toEqual([["Kieran"], SOMEONE_ELSE]);
    expect(read("flight", ["James Example"], { known }).on).toEqual([]);
  });
});

describe("what someone chose", () => {
  const chosen = (on: WhoIsOn | null, travellers = three, known = NOTHING_KNOWN) =>
    whoOf({ category: "flight", people: ["Kieran"] }, { on, version: 3 }, travellers, known);

  it("wins over the names, even when it's nobody", () => {
    expect(chosen(["Jimmy"])).toMatchObject({ on: ["Jimmy"], isChosen: true, version: 3 });
    expect(chosen([])).toMatchObject({ on: [], isChosen: true });
    // Undone, so back to the names.
    expect(chosen(null)).toMatchObject({ on: ["Kieran"], isChosen: false, version: 3 });
  });

  it("drops someone taken off the trip, and brings them back with them", () => {
    const without = going("Gwen", "Kieran");
    expect(chosen(["Jimmy", "Kieran"], without).on).toEqual(["Kieran"]);
    expect(chosen(["Jimmy"], without).on).toEqual([]);
    expect(chosen(["Jimmy", "Kieran"]).on).toEqual(["Jimmy", "Kieran"]);
  });

  it("includes people who join later only when it's everyone", () => {
    const four = going("Gwen", "Jimmy", "Kieran", "Priya");
    expect(chosen("everyone", four).on).toBe("everyone");
    expect(chosen(["Gwen", "Jimmy", "Kieran"]).on).toBe("everyone");
    expect(chosen(["Gwen", "Jimmy", "Kieran"], four).on).toHaveLength(3);
  });

  it("knows the name of someone taken off, and counts them out", () => {
    const known = { said: [], gone: going("Jimmy") };
    const travellers = going("Gwen", "Kieran", "Priya");
    const flight = { category: "flight" as const, people: ["Jimmy Example", "Kieran Example"] };
    expect(whoOf(flight, undefined, travellers, known).on).toEqual(["Kieran"]);
    // Two names and two people, but not the same two.
    expect(whoOf(flight, undefined, going("Gwen", "Kieran"), known).on).toEqual(["Kieran"]);
    expect(whoOf({ ...flight, people: ["Jimmy"] }, undefined, travellers, known).on).toEqual([]);
  });
});

describe("one flight, booked separately", () => {
  const four = going("Gwen", "Jimmy", "Kieran", "Priya");
  const pair = { id: "a", who: who(["Gwen", "Kieran"]) };
  const jimmys = { id: "b", who: who(["Jimmy"]) };
  const open = { id: "c", who: who([]) };
  const share = (wanted: WhoIsOn, ...bookings: (typeof pair)[]) => shareOut(bookings, wanted, four);

  it("is for everyone on any of them, and not said while one of them isn't", () => {
    expect(whoTogether([pair.who, jimmys.who], four)).toEqual(["Gwen", "Jimmy", "Kieran"]);
    expect(whoTogether([pair.who, jimmys.who], three)).toBe("everyone");
    expect(whoTogether([pair.who, open.who], four)).toEqual([]);
    // Someone said nobody else is on that one.
    expect(whoTogether([pair.who, who([], { isChosen: true })], four)).toEqual(["Gwen", "Kieran"]);
  });

  it("changes only the bookings it has to", () => {
    expect(share(["Gwen", "Jimmy"], pair, jimmys)).toEqual([{ id: "a", on: ["Gwen"] }]);
    expect(share(["Gwen", "Kieran"], pair, jimmys)).toEqual([{ id: "b", on: [] }]);
    expect(share(["Gwen", "Jimmy", "Kieran"], pair, jimmys)).toEqual([]);
    expect(share("everyone", pair, jimmys)).toEqual([{ id: "a", on: "everyone" }]);
    expect(share([], pair, jimmys)).toEqual([
      { id: "a", on: [] },
      { id: "b", on: [] },
    ]);
  });

  it("puts new people on the booking that nobody had said", () => {
    expect(share(["Gwen", "Kieran", "Priya"], pair, open)).toEqual([{ id: "c", on: ["Priya"] }]);
    // Saying it's just those two settles the other one.
    expect(share(["Gwen", "Kieran"], pair, open)).toEqual([{ id: "c", on: [] }]);
  });

  it("always adds up to what was asked for", () => {
    const wants: WhoIsOn[] = ["everyone", [], ["Priya"], ["Gwen", "Priya"], ["Jimmy", "Kieran"]];
    const sets = [
      [pair, jimmys],
      [pair, open],
      [open, jimmys],
      [{ id: "a", who: who("everyone") }, jimmys],
    ];
    for (const bookings of sets) {
      for (const wanted of wants) {
        const shares = share(wanted, ...bookings);
        const after = bookings.map(({ id, who: before }) => {
          const now = shares.find((one) => one.id === id);
          return now ? who(now.on, { isChosen: true }) : before;
        });
        expect(whoTogether(after, four), JSON.stringify([bookings, wanted])).toEqual(wanted);
      }
    }
  });
});

it("ticks people, and all of them is everyone", () => {
  expect(toggleWho(["Gwen", "Kieran"], "Jimmy", three)).toBe("everyone");
  expect(toggleWho("everyone", "Jimmy", three)).toEqual(["Gwen", "Kieran"]);
  expect(toggleWho("everyone", "everyone", three)).toEqual([]);
  expect(toggleWho([], "Kieran", three)).toEqual(["Kieran"]);
});

describe("whoLabel", () => {
  const eight = going("Ana", "Ben", "Cal", "Dee", "Eve", "Fay", "Gus", "Hal");
  const label = (on: WhoIsOn, travellers = eight, you: string | null = "Ben") =>
    whoLabel(on, travellers, you);

  it("puts you first, and says up to three names", () => {
    expect(label(["Ben"])).toBe("Just you");
    expect(label(["Ana"])).toBe("Ana");
    expect(label(["Ana", "Ben"])).toBe("You and Ana");
    expect(label(["Ana", "Ben", "Cal"])).toBe("You, Ana and Cal");
    expect(label(["Ana", "Cal"])).toBe("Ana and Cal");
    expect(label(["Ana", "Ben"], eight, null)).toBe("Ana and Ben");
  });

  it("shortens longer lists", () => {
    expect(label(["Ana", "Ben", "Cal", "Dee"])).toBe("You, Ana and 2 others");
    expect(label(["Ana", "Cal", "Dee", "Eve", "Fay"])).toBe("Ana, Cal and 3 others");
  });

  it("says who's missing when that's one or two of a longer list", () => {
    const but = (...missing: string[]) =>
      eight.map(({ id }) => id).filter((id) => !missing.includes(id));
    expect(label(but("Ana"))).toBe("Everyone except Ana");
    expect(label(but("Ana", "Ben"))).toBe("Everyone except you and Ana");
    expect(label(but("Ana", "Cal", "Dee"))).toBe("You, Eve and 3 others");
    // Shorter as names.
    expect(label(["Gwen", "Kieran"], three, "Kieran")).toBe("You and Gwen");
  });

  it("says everyone, or nothing when nobody has said", () => {
    expect(label("everyone")).toBe("Everyone");
    expect(label([])).toBeNull();
  });

  it("fits in a sentence without touching names", () => {
    expect(["Just you", "You and Ana", "Everyone except Ana", "Ana"].map(inSentence)).toEqual([
      "just you",
      "you and Ana",
      "everyone except Ana",
      "Ana",
    ]);
  });
});
