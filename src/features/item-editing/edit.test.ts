import { describe, expect, it } from "vitest";

import type { RawFlight, RawItem, TripItem } from "@/features/extraction/items/schema";
import { validateItems } from "@/features/extraction/items/validate";
import type { Secrets } from "@/features/trip-items/secrets";

import { acceptAsIs, applyEdit, droppedSecrets, toEditView } from "./edit";
import type { EditView } from "./schema";

const rawStay: RawItem = {
  category: "stay",
  kind: "hotel",
  title: "Hotel Falso",
  provider: "Fake Stays",
  reference: "HIDE1234",
  startsLocal: "2027-06-11T15:00",
  endsLocal: "2027-06-14T11:00",
  timeZone: "Europe/Madrid",
  endTimeZone: null,
  location: "Calle Inventada 12",
  endLocation: "",
  people: ["Sam Smith"],
  details: [{ label: "Breakfast", value: "Included" }],
  privateDetails: [
    { label: "Lockbox 7714", value: "in the porch" },
    { label: "Wifi password", value: "sardinas2027" },
  ],
  price: "384.00 EUR",
  summary: "Three nights.",
};
const rawFlight: RawFlight = {
  provider: "Fake Air",
  reference: "FLYREF1",
  people: ["SMITH/SAM MR"],
  segments: [
    {
      airline: "",
      flightNumber: "FK101",
      departure: { airport: "LGW", localTime: "2027-06-11T09:10", timeZone: "Europe/London" },
      arrival: { airport: "AGP", localTime: "2027-06-11T12:55", timeZone: "Europe/Madrid" },
    },
  ],
  details: [],
  price: "",
};
const [flight, stay] = validateItems([rawFlight], [rawStay]);

const secretsOf = (...items: TripItem[]): Secrets => ({
  references: items.map((item) => item.reference),
  privateValues: items.flatMap((item) =>
    item.category === "flight" ? [] : item.privateDetails.map(({ value }) => value),
  ),
  prices: items.map((item) => item.price),
});
const secrets = secretsOf(flight, stay);

/** Opens the form, changes some fields, and saves it. */
function edit(stored: TripItem, change: (view: Omit<EditView, "who">) => void, known = secrets) {
  const view = structuredClone(toEditView(stored, 3, known));
  change(view);
  return applyEdit(stored, view, known);
}

describe("what the form is given", () => {
  it("says which private values there are, never what they are", () => {
    const view = toEditView(stay, 3, secrets);
    expect(view.kept).toEqual({
      reference: true,
      price: true,
      privateDetails: [
        { index: 0, kind: "Door or entry code", value: null },
        { index: 1, kind: "Wifi", value: null },
      ],
    });
    // Even a label can hold a code.
    expect(JSON.stringify(view)).not.toMatch(/HIDE1234|7714|porch|sardinas|384/);
  });

  it("doesn't quote a value that failed a check", () => {
    const issues = [`leg 1 flight number: can't use "FLYREF1X"`, "leg 1: no flight number"];
    expect(toEditView({ ...flight, issues }, 0, secrets).issues).toEqual([
      "leg 1 flight number: we couldn't use what the booking says",
      "leg 1: no flight number",
    ]);
  });
});

describe("saving an edit", () => {
  it("changes nothing when nothing was touched", () => {
    expect(edit(stay, () => {})).toEqual({ item: stay, problems: [], isTextHidden: false });
    expect(edit(flight, () => {}).item).toEqual(flight);
  });

  it("works out the instants again from the printed times and zones", () => {
    const { item } = edit(stay, (view) => {
      Object.assign(view.item, { startsLocal: "2027-06-11T16:30", timeZone: "Europe/London" });
    });
    expect(item).toMatchObject({
      startsLocal: "2027-06-11T16:30",
      startsAt: "2027-06-11T15:30:00.000Z",
      endsAt: "2027-06-14T10:00:00.000Z",
      reference: "HIDE1234",
    });
  });

  it("keeps an exact instant that has no zone, until its time changes", () => {
    const [marked] = validateItems(
      [
        {
          ...rawFlight,
          segments: [
            {
              ...rawFlight.segments[0],
              arrival: {
                airport: "AGP",
                localTime: "2027-06-11T12:55",
                timeZone: null,
                at: "2027-06-11T10:55:00.000Z",
              },
            },
          ],
        },
      ],
      [],
    );
    const arrival = (change: (view: Omit<EditView, "who">) => void) => {
      const { item } = edit(marked, change);
      return item.category === "flight" ? item.segments[0].arrival.at : undefined;
    };
    expect(arrival((view) => (view.item.people = ["Jo"]))).toBe("2027-06-11T10:55:00.000Z");
    expect(
      arrival((view) => {
        if (view.item.category === "flight")
          view.item.segments[0].arrival.localTime = "2027-06-11T13:55";
      }),
    ).toBeNull();
  });

  it("clears what was flagged once someone has saved it", () => {
    const flagged = { ...stay, issues: ['end: can\'t use "soon"'] };
    expect(edit(flagged, () => {}).item.issues).toEqual([]);
  });

  it("accepts an item as it is, unless it can't be right", () => {
    const issues = ["private value in shared text"];
    expect(acceptAsIs({ ...stay, issues }, secrets)).toMatchObject({ item: stay, problems: [] });
    const backwards = { ...stay, endsLocal: "2027-06-10", endsAt: null } as TripItem;
    expect(acceptAsIs(backwards, secrets).problems).toEqual(["ends before it starts"]);
  });

  it("won't save what can't be right", () => {
    const { problems } = edit(stay, ({ item }) => {
      if (item.category !== "flight") item.endsLocal = "2027-06-10";
    });
    expect(problems).toEqual(["ends before it starts"]);
  });

  it("replaces, clears or keeps each private value", () => {
    const { item } = edit(stay, (view) => {
      view.kept.reference = false;
      view.item.reference = "NEW9876";
      view.kept.price = false;
      view.kept.privateDetails[0].value = "under the mat 42";
      view.kept.privateDetails[1].value = "";
      if (view.item.category !== "flight")
        view.item.privateDetails.push({ label: "PIN", value: "9911" });
    });
    expect(item).toMatchObject({
      reference: "NEW9876",
      price: null,
      privateDetails: [
        { label: "Lockbox 7714", value: "under the mat 42" },
        { label: "PIN", value: "9911" },
      ],
    });
  });
});

describe("private values in text the group reads", () => {
  it("hides one the editor can't see, whoever's it is", () => {
    const { item, isTextHidden } = edit(stay, ({ item }) => {
      Object.assign(item, { title: "Hotel HIDE1234", summary: "Fly in on FLYREF1" });
      item.people = ["Sam Smith", "Jo sardinas2027"];
    });
    expect(item).toMatchObject({
      title: "Hotel [hidden]",
      summary: "Fly in on [hidden]",
      people: ["Sam Smith", "Jo [hidden]"],
    });
    expect(isTextHidden).toBe(true);
  });

  it("hides one typed in the same edit", () => {
    const { item, isTextHidden } = edit(stay, (view) => {
      view.kept.privateDetails[0].value = "code 8899";
      Object.assign(view.item, { summary: "Use code 8899" });
    });
    expect(item).toMatchObject({ summary: "Use [hidden]" });
    expect(isTextHidden).toBe(true);
  });

  it("keeps the stored text behind [hidden] when it's left alone, and the word when it's not", () => {
    // Read before the flight was added, so its text still holds the flight's reference.
    const stored = { ...stay, title: "Hotel for FLYREF1", summary: "After FLYREF1" } as TripItem;
    expect(toEditView(stored, 0, secrets).item).toMatchObject({ title: "Hotel for [hidden]" });
    const { item, isTextHidden } = edit(stored, ({ item }) =>
      Object.assign(item, { summary: "After [hidden], late" }),
    );
    expect(item).toMatchObject({ title: "Hotel for FLYREF1", summary: "After [hidden], late" });
    expect(isTextHidden).toBe(false);
  });
});

describe("where a coach goes from and to", () => {
  const [coach] = validateItems(
    [],
    [
      {
        ...rawStay,
        category: "transport",
        kind: "coach",
        title: "Coach",
        location: "Barcelona Airport, T1",
        endLocation: "Pas de la Casa",
      },
    ],
  );

  it("hides private values in the drop-off, and keeps a ticket number found there", () => {
    const { item, isTextHidden } = edit(coach, (view) => {
      Object.assign(view.item, { endLocation: "Square HIDE1234, voucher number PR000009" });
    });
    expect(item).toMatchObject({ endLocation: "Square [hidden], voucher number [hidden]" });
    expect(JSON.stringify(item)).toContain('"value":"PR000009"');
    expect(isTextHidden).toBe(true);
    const stored = { ...coach, endLocation: "Square, code sardinas2027" } as TripItem;
    expect(toEditView(stored, 0, secrets).item).toMatchObject({
      endLocation: "Square, code [hidden]",
    });
    // Left alone, what's stored stays.
    expect(edit(stored, () => {}).item).toEqual(stored);
  });

  it("drops the drop-off when it's no longer a journey", () => {
    const { item } = edit(coach, (view) => Object.assign(view.item, { kind: "car hire" }));
    expect(item).toMatchObject({ location: "Barcelona Airport, T1", endLocation: null });
  });
});

describe("ticket numbers stored in shared text before they were kept out of it", () => {
  const old = {
    ...stay,
    title: "Hotel Falso, ticket B00000002",
    summary: "Ticket numbers are B00000002 and B00000003.",
    people: ["Sam Smith", "Jo, ticket B00000002"],
    details: [
      { label: "Voucher", value: "PR000001" },
      { label: "Breakfast", value: "Included" },
    ],
  } as TripItem;

  it("aren't in the form, and stay stored when left alone", () => {
    expect(JSON.stringify(toEditView(old, 0, secrets))).not.toMatch(/B0000|PR000/);
    expect(edit(old, () => {})).toEqual({ item: old, problems: [], isTextHidden: false });
  });

  it("move to the private details when the text around them changes", () => {
    const { item, isTextHidden } = edit(old, (view) => {
      Object.assign(view.item, { summary: "Three nights." });
      view.item.details[0].value = "Not included";
    });
    expect(item).toMatchObject({
      title: "Hotel Falso, ticket B00000002",
      summary: "Three nights.",
      people: ["Sam Smith", "Jo, ticket B00000002"],
      details: [{ label: "Breakfast", value: "Not included" }],
    });
    const values = item.category === "flight" ? [] : item.privateDetails.map(({ value }) => value);
    expect(values).toEqual(["in the porch", "sardinas2027", "B00000003", "PR000001"]);
    expect(isTextHidden).toBe(false);
    expect(droppedSecrets(old, item)?.references).toEqual(["B00000003", "PR000001"]);
  });

  it("hides a new one, and keeps it once", () => {
    const { item, isTextHidden } = edit(stay, (view) => {
      Object.assign(view.item, { summary: "Voucher number PR000009, booking HIDE1234" });
    });
    expect(item).toMatchObject({ summary: "Voucher number [hidden], booking [hidden]" });
    const values = item.category === "flight" ? [] : item.privateDetails.map(({ value }) => value);
    expect(values).toEqual(["in the porch", "sardinas2027", "PR000009"]);
    expect(isTextHidden).toBe(true);
  });

  it("aren't in a flight's airline either", () => {
    const stored = structuredClone(flight);
    if (stored.category === "flight") stored.segments[0].airline = "Fake Air, booking FLYREF1";
    expect(JSON.stringify(toEditView(stored, 0, secrets))).not.toContain("FLYREF1");
    expect(edit(stored, ({ item }) => (item.people = ["Jo"])).item).toMatchObject({
      segments: [{ airline: "Fake Air, booking FLYREF1" }],
    });
  });
});

it("names the private values an edit dropped, to hide them for good", () => {
  expect(droppedSecrets(stay, { ...stay, title: "Other" } as TripItem)).toBeNull();
  const after = { ...stay, reference: "NEW9876", privateDetails: [] } as TripItem;
  expect(droppedSecrets(stay, after)).toEqual({
    references: ["HIDE1234"],
    privateValues: ["in the porch", "sardinas2027"],
    prices: [],
  });
});
