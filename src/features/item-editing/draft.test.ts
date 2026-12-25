import { expect, it } from "vitest";

import { who } from "@/features/trip-items/test-items";

import { isChanged, rebase, type Draft } from "./draft";

const opened: Draft = {
  version: 1,
  item: {
    category: "food",
    kind: "dinner",
    title: "Casa Falsa",
    provider: "",
    reference: null,
    startsLocal: "2027-06-13T20:30",
    endsLocal: null,
    timeZone: "Europe/Madrid",
    endTimeZone: null,
    location: "",
    endLocation: "",
    people: [],
    details: [],
    privateDetails: [],
    price: "",
    summary: "",
  },
  kept: {
    reference: true,
    price: false,
    privateDetails: [{ index: 0, kind: "PIN", value: null }],
  },
  who: who([]),
};
const change = (draft: Draft, item: object, kept: Partial<Draft["kept"]> = {}): Draft => ({
  ...draft,
  item: { ...draft.item, ...item },
  kept: { ...draft.kept, ...kept },
});

it("puts one person's changes on top of another's, and says what both changed", () => {
  const mine = change(opened, { title: "Late dinner", location: "Plaza 3" });
  const latest = { ...change(opened, { title: "Dinner", summary: "Table for 4" }), version: 2 };
  const { draft, both, isPrivateReset } = rebase(opened, mine, latest);
  expect(draft).toMatchObject({
    version: 2,
    item: { title: "Late dinner", location: "Plaza 3", summary: "Table for 4" },
    kept: opened.kept,
  });
  expect(both).toEqual(["title"]);
  expect(isPrivateReset).toBe(false);
});

it("keeps a new reference, and notices when someone else added one too", () => {
  const none = change(opened, {}, { reference: false });
  const mine = change(none, { reference: "MINE123" });
  const latest = { ...opened, version: 2 };
  const { draft, both } = rebase(none, mine, latest);
  expect(draft.kept.reference).toBe(false);
  expect(draft.item.reference).toBe("MINE123");
  expect(both).toEqual(["booking reference"]);
  // Left alone, the other person's stays.
  expect(rebase(none, none, latest).draft.kept.reference).toBe(true);
});

it("asks for changes to stored private details again, as they may have moved", () => {
  const mine = change(
    opened,
    { privateDetails: [{ label: "Gate", value: "1234" }] },
    { privateDetails: [{ index: 0, kind: "PIN", value: "" }] },
  );
  const { draft, isPrivateReset } = rebase(opened, mine, { ...opened, version: 2 });
  expect(isPrivateReset).toBe(true);
  expect(draft.kept.privateDetails).toEqual(opened.kept.privateDetails);
  expect(draft.item).toMatchObject({ privateDetails: [{ label: "Gate", value: "1234" }] });
});

it("has nothing left to save when the newer version says the same", () => {
  const mine = change(opened, { title: "Late dinner" });
  const latest = { ...mine, version: 2 };
  expect(isChanged(latest, rebase(opened, mine, latest).draft)).toBe(false);
});

it("keeps who someone chose, and says when someone else chose too", () => {
  const mine = { ...opened, who: who(["sam"]) };
  expect(isChanged(opened, mine)).toBe(true);
  const renamed = { ...change(opened, { title: "Dinner" }), version: 2 };
  expect(rebase(opened, mine, renamed)).toMatchObject({
    draft: { version: 2, item: { title: "Dinner" }, who: { on: ["sam"] } },
    both: [],
  });
  const latest = { ...opened, who: who("everyone", { version: 1 }) };
  expect(rebase(opened, mine, latest)).toMatchObject({
    draft: { who: { on: ["sam"], version: 1 } },
    both: ["who it's for"],
  });
  expect(rebase(opened, opened, latest).draft.who.on).toBe("everyone");
});
