import { describe, expect, it } from "vitest";

import type { ReviewItem } from "@/features/extraction/items/schema";
import type { EditView } from "@/features/item-editing/schema";

import type { Change, Field } from "./answer";
import { going, who } from "@/features/trip-items/test-items";
import { NOTHING_KNOWN } from "@/features/trip-items/who";
import { resolveAnswer } from "./changes";

const field = (name: Field["name"], value: string, more: Partial<Field> = {}): Field => ({
  name,
  value,
  leg: 0,
  label: "",
  ...more,
});
const add = (...fields: Field[]): Change => ({ action: "add", item: "", fields });
const edit = (item: string, ...fields: Field[]): Change => ({ action: "edit", item, fields });
const remove = (item: string): Change => ({ action: "remove", item, fields: [] });

const dinner: EditView = {
  version: 4,
  item: {
    category: "food",
    kind: "restaurant",
    title: "Dinner at Casa Falsa",
    provider: "",
    reference: null,
    startsLocal: "2027-01-02T20:30",
    endsLocal: "2027-01-02T22:30",
    timeZone: "Europe/Andorra",
    endTimeZone: null,
    location: "Plaça Inventada 3",
    endLocation: "",
    people: ["Maya", "Jonah"],
    details: [{ label: "Table for", value: "3" }],
    privateDetails: [],
    price: "",
    summary: "",
  },
  kept: {
    reference: true,
    price: true,
    privateDetails: [{ index: 0, kind: "Door or entry code", value: null }],
  },
  issues: [],
  who: who([]),
};
const london = { airport: "LGW", localTime: "2027-01-05T22:05", timeZone: "Europe/London" };
const flight: EditView = {
  version: 0,
  item: {
    category: "flight",
    provider: "Fake Air",
    reference: null,
    people: [],
    details: [],
    price: "",
    segments: [
      {
        airline: "",
        flightNumber: "FK761",
        departure: { airport: "BCN", localTime: "2027-01-05T20:40", timeZone: "Europe/Madrid" },
        arrival: london,
      },
    ],
  },
  kept: { reference: false, price: false, privateDetails: [] },
  issues: [],
  who: who([]),
};

const resolve = (changes: Change[], uses: string[] = [], message = "") =>
  resolveAnswer(
    { changes, reply: "", uses },
    {
      ids: new Map([
        ["i1", "dinner"],
        ["i2", "flight"],
        ["i3", "gone"],
      ]),
      timeZone: "Europe/Andorra",
      writer: { name: "Maya", message },
      viewOf: async (id) => ({ dinner, flight })[id] ?? null,
    },
  );
const general = (item: ReviewItem) => item as Exclude<ReviewItem, { category: "flight" }>;

describe("adding", () => {
  it("makes a whole item from what was said, in the trip's time zone", async () => {
    const { adds, problems } = await resolve([
      add(
        field("category", "Activity"),
        field("title", "Skiing and snowboarding"),
        field("startsLocal", "2026-12-31"),
        field("endsLocal", "2027-01-04"),
      ),
    ]);
    expect(problems).toEqual([]);
    expect(adds).toEqual([
      {
        category: "activity",
        kind: "activity",
        title: "Skiing and snowboarding",
        provider: "",
        reference: null,
        startsLocal: "2026-12-31",
        endsLocal: "2027-01-04",
        timeZone: "Europe/Andorra",
        endTimeZone: null,
        location: "",
        endLocation: "",
        people: [],
        details: [],
        privateDetails: [],
        price: "",
        summary: "",
      },
    ]);
  });

  it('doesn\'t put down the writer alone for what they say "we" are doing', async () => {
    const people = async (message: string, ...names: string[]) => {
      const fields = [field("category", "food"), field("title", "Lunch")];
      const { adds } = await resolve(
        [add(...fields, ...names.map((name) => field("people", name)))],
        [],
        message,
      );
      return adds[0].people;
    };
    expect(await people("We're having lunch", "Maya Example")).toEqual([]);
    expect(await people("We're having lunch", "Jonah")).toEqual(["Jonah"]);
    expect(await people("We're having lunch", "Maya", "Jonah")).toEqual(["Maya", "Jonah"]);
    expect(await people("I'm having lunch while we wait", "Maya")).toEqual(["Maya"]);
  });

  it("makes a flight from its legs", async () => {
    const leg = (number: number) => ({ leg: number });
    const { adds, problems } = await resolve([
      add(
        field("category", "flight"),
        field("people", "Priya, Sam"),
        field("flightNumber", "FK1", leg(1)),
        field("departureAirport", "BCN", leg(1)),
        field("departureTime", "2027-01-06T11:15", leg(1)),
        field("departureTimeZone", "Europe/Madrid", leg(1)),
        field("arrivalAirport", "LGW", leg(1)),
        field("flightNumber", "FK2", leg(2)),
      ),
    ]);
    expect(problems).toEqual([]);
    expect(adds[0]).toMatchObject({
      people: ["Priya", "Sam"],
      segments: [
        { flightNumber: "FK1", departure: { airport: "BCN" }, arrival: { airport: "LGW" } },
        { flightNumber: "FK2" },
      ],
    });
  });

  it("says what's wrong, in words that say how to put it right", async () => {
    const { adds, problems } = await resolve([
      add(field("title", "Dinner")),
      add(field("category", "food"), field("title", "Dinner"), field("startsLocal", "tonight")),
      add(field("category", "food")),
      add(field("category", "flight"), field("startsLocal", "2027-01-06")),
      add(
        field("category", "food"),
        field("title", "Late"),
        field("startsLocal", "2027-01-03"),
        field("endsLocal", "2027-01-02"),
      ),
    ]);
    expect(adds).toEqual([]);
    expect(problems).toEqual([
      expect.stringMatching(/^change 1 \(add\): category has to be one of flight, stay/),
      'change 2 (add): start: can\'t use "tonight"',
      "change 3 (add): title: it needs one",
      expect.stringMatching(/^change 4 \(add\): a flight has no startsLocal/),
      "change 4 (add): a flight needs at least one leg",
      "change 5 (add): ends before it starts",
    ]);
  });

  it("takes no more than ten", async () => {
    const one = add(field("category", "food"), field("title", "Snack"));
    const { adds, isCutShort } = await resolve(Array.from({ length: 12 }, () => one));
    expect([adds.length, isCutShort]).toEqual([10, true]);
  });
});

describe("editing", () => {
  it("changes only what was said, and keeps every private value it never saw", async () => {
    const { edits } = await resolve([
      edit("i1", field("startsLocal", "2027-01-02T21:00")),
      edit("I1", field("detail", "5", { label: "table for" })),
    ]);
    // Two edits of one item are one card.
    expect(edits.map((one) => one.edit)).toEqual([
      {
        version: 4,
        item: {
          ...dinner.item,
          startsLocal: "2027-01-02T21:00",
          details: [{ label: "Table for", value: "5" }],
        },
        kept: { reference: true, price: true, privateDetails: [{ index: 0, value: null }] },
      },
    ]);
  });

  it("replaces a reference, and adds to the private details", async () => {
    const { edits } = await resolve([
      edit("i1", field("reference", "NEW123"), field("privateDetail", "9026", { label: "Gate" })),
    ]);
    expect(edits[0].edit).toMatchObject({
      item: { reference: "NEW123", privateDetails: [{ label: "Gate", value: "9026" }] },
      kept: { reference: false, price: true, privateDetails: [{ index: 0, value: null }] },
    });
  });

  it("clears with an empty value, and replaces the people", async () => {
    const { edits } = await resolve([
      edit(
        "i1",
        field("endsLocal", ""),
        field("detail", "", { label: "Table for" }),
        field("people", "Priya"),
      ),
    ]);
    expect(edits[0].edit.item).toMatchObject({ endsLocal: null, details: [], people: ["Priya"] });
  });

  it("changes a leg of a flight, and won't make one of anything else", async () => {
    const { edits, problems } = await resolve([
      edit("i2", field("departureTime", "2027-01-05T21:55")),
      edit("i1", field("category", "flight")),
    ]);
    expect(edits[0].edit.item).toMatchObject({
      segments: [{ flightNumber: "FK761", departure: { localTime: "2027-01-05T21:55" } }],
    });
    expect(problems).toEqual([expect.stringMatching(/^i1: a flight can't become/)]);
  });

  it("notices when nothing would change", async () => {
    const { edits, unchanged } = await resolve([
      edit("i1", field("startsLocal", "2027-01-02T20:30")),
    ]);
    expect([edits, unchanged]).toEqual([[], ["dinner"]]);
  });

  it("leaves the item it was given as it was", () => {
    expect(general(dinner.item).details).toEqual([{ label: "Table for", value: "3" }]);
  });
});

describe("removing and using", () => {
  it("knows the trip's items by their short ids, and no others", async () => {
    const result = await resolve([remove("i1"), remove("i3"), remove("i9")], ["i2", "i2", "x"]);
    expect(result.removals).toEqual(["dinner"]);
    expect(result.uses).toEqual(["flight"]);
    expect(result.problems).toEqual([
      "i3: there's no such item on the trip",
      "i9: there's no such item on the trip",
    ]);
  });

  it("removes once, whatever else was said about the item", async () => {
    const { removals, edits } = await resolve([
      edit("i1", field("title", "Supper")),
      remove("i1"),
      remove("i1"),
    ]);
    expect([removals, edits]).toEqual([["dinner"], []]);
  });
});

describe("who an edit puts on a plan", () => {
  const travellers = going("Jonah", "Maya", "Priya");
  const change = async (on: string[], message: string, ...names: string[]) => {
    const view = { ...dinner, who: who(on, { version: 2 }) };
    const { edits, unchanged } = await resolveAnswer(
      { changes: [edit("i1", ...names.map((name) => field("people", name)))], reply: "", uses: [] },
      {
        ids: new Map([["i1", "dinner"]]),
        timeZone: null,
        writer: { name: "Maya", message },
        going: { travellers, known: NOTHING_KNOWN },
        viewOf: async () => view,
      },
    );
    return edits[0]?.edit ?? unchanged;
  };

  it("changes who it's for, and leaves the booking's own names", async () => {
    expect(await change(["Maya"], "Priya is coming too", "Maya", "Priya")).toMatchObject({
      item: { people: ["Maya", "Jonah"] },
      who: { on: ["Maya", "Priya"], version: 2 },
    });
    expect(await change(["Maya"], "it's for us all", "")).toMatchObject({
      who: { on: "everyone", version: 2 },
    });
  });

  it("does nothing when it's for them already", async () => {
    expect(await change(["Maya"], "it's just me", "Maya")).toEqual(["dinner"]);
  });

  it("only changes the names when it can't place one", async () => {
    const changed = await change(["Maya"], "Robin is coming", "Maya", "Robin");
    expect(changed).toMatchObject({ item: { people: ["Maya", "Robin"] } });
    expect(changed).not.toHaveProperty("who");
  });
});
