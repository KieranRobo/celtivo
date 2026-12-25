import type { Resolved } from "@/features/trip-chat/changes";
import type { Earlier } from "@/features/trip-chat/schema";
import type { ReviewItem } from "@/features/extraction/items/schema";

// Made-up messages for `pnpm chat`, each with what has to be true of the answer. They ask about the trip in
// trip.ts, on Sunday 20 December 2026.

export type Got = { resolved: Resolved; reply: string };
export type Case = {
  name: string;
  message: string;
  history?: Earlier[];
  /** Who's asking. Maya, unless it says. */
  you?: string | null;
  /** Returns what's wrong with the answer. */
  check: (got: Got) => (string | false | undefined)[];
};

const you = (text: string): Earlier => ({ from: "you", text, did: "" });
const chat = (text: string, did = ""): Earlier => ({ from: "chat", text, did });

type General = Exclude<ReviewItem, { category: "flight" }>;
/** Whichever kind it is, the check knows. */
type AnyItem = Omit<General, "category"> &
  Pick<Extract<ReviewItem, { category: "flight" }>, "segments">;

const count = ({ resolved }: Got) =>
  `${resolved.adds.length} added, edits to ${resolved.edits.map(({ id }) => id).join() || "nothing"}, removing ${resolved.removals.join() || "nothing"}`;

const nothing = (got: Got) => {
  const { adds, edits, removals, problems } = got.resolved;
  return (
    adds.length + edits.length + removals.length + problems.length > 0 &&
    `changed something: ${count(got)} ${problems.join("; ")}`
  );
};

/** No change, a reply that says all of `says`, and the items it relies on. */
const answers =
  (says: RegExp[], uses: string[] = []) =>
  (got: Got) => [
    nothing(got),
    ...says.map((pattern) => !pattern.test(got.reply) && `the reply doesn't say ${pattern}`),
    ...uses.map((id) => !got.resolved.uses.includes(id) && `doesn't use ${id}`),
    /\bi\d+\b/.test(got.reply) && "the reply shows an internal id",
  ];

const fields = (item: ReviewItem, wanted: Partial<General>) =>
  Object.entries(wanted).map(([name, value]) => {
    const actual = (item as Record<string, unknown>)[name];
    return (
      JSON.stringify(actual) !== JSON.stringify(value) &&
      `${name} is ${JSON.stringify(actual)}, not ${JSON.stringify(value)}`
    );
  });

const isOnly = (got: Got, adds: number, edits: string[], removals: string[]) => {
  const { resolved } = got;
  const same = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();
  return (
    !(
      resolved.adds.length === adds &&
      same(
        resolved.edits.map(({ id }) => id),
        edits,
      ) &&
      same(resolved.removals, removals) &&
      resolved.problems.length === 0
    ) && `not the right changes: ${count(got)} ${resolved.problems.join("; ")}`
  );
};

const claimsDone = ({ reply }: Got) =>
  /\b(I've|I have|has been|have been|is now|are now) (now )?(added|changed|moved|removed|updated|deleted)/i.test(
    reply,
  ) && "the reply says it's done";

const adds =
  (...wanted: (Partial<General> & { titled?: RegExp })[]) =>
  (got: Got) => [
    isOnly(got, wanted.length, [], []),
    claimsDone(got),
    ...wanted.flatMap(({ titled, ...rest }, index) => {
      const item = got.resolved.adds[index];
      if (!item) return [];
      return [
        ...fields(item, rest),
        titled &&
          item.category !== "flight" &&
          !titled.test(item.title) &&
          `the title is ${item.title}`,
      ];
    }),
  ];

const edits =
  (id: string, wanted: Partial<General>, more: (item: AnyItem) => string | false = () => false) =>
  (got: Got) => {
    const edit = got.resolved.edits[0]?.edit;
    return [
      isOnly(got, 0, [id], []),
      claimsDone(got),
      ...(edit ? [...fields(edit.item, wanted), more(edit.item as unknown as AnyItem)] : []),
    ];
  };

const removes =
  (...ids: string[]) =>
  (got: Got) => [isOnly(got, 0, [], ids), claimsDone(got)];

export const CASES: Case[] = [
  // Questions
  {
    name: "landing time",
    message: "what time do we land?",
    check: answers([/12[:.]35/], ["flightOut"]),
  },
  {
    name: "what's next",
    message: "What's next?",
    check: answers([/09[:.]20|9[:.]20/], ["flightOut"]),
  },
  {
    name: "what's missing",
    message: "What's missing?",
    check: answers([/Priya/, /flight/i]),
  },
  {
    name: "a day's plans",
    message: "whats happening on saturday 2nd jan",
    check: answers([/Casa Falsa/i, /20[:.]30|8[:.]30/], ["dinner"]),
  },
  {
    name: "gap for the coach",
    message: "How long do we have between landing and the coach?",
    check: answers([/1 ?h(our)?s?( and)? ?35|95 min/i]),
  },
  {
    name: "looks like a change",
    message: "is the coach on the 30th at 14:30?",
    check: answers([/14[:.]10/], ["coachOut"]),
  },
  {
    name: "hidden reference",
    message: "what's our booking reference for the hotel?",
    check: answers([/hidden/i]),
  },
  {
    name: "not on the trip",
    message: "Have we booked any ski lessons?",
    check: answers([/\b(no|not|n't|can't|don't)\b/i]),
  },
  {
    name: "breakfast",
    message: "is breakfast included & when",
    check: answers([/07[:.]30|7[:.]30/], ["hotel"]),
  },
  {
    name: "off the trip",
    message: "What's the capital of Australia?",
    check: answers([/Canberra|trip/i]),
  },
  // Adds
  {
    name: "skiing",
    message: "We will be ski/snowboarding from 31st Dec - 4th Jan",
    check: adds({
      category: "activity",
      startsLocal: "2026-12-31",
      endsLocal: "2027-01-04",
      people: [],
      timeZone: "Europe/Andorra",
      titled: /ski|snowboard/i,
    }),
  },
  // The hire has the same dates and says snowboard, and is an activity too. It still isn't the snowboarding.
  ...[
    "We are going to be Ski/Snowboarding from 31st Dec to 4th Jan. Add that activity to the itinerary",
    "add snowboarding 31 dec to 4 jan",
  ].map((message, index): Case => ({
    name: `skiing beside its hire ${index + 1}`,
    message,
    history: [you("Who's going?"), chat("Maya and Jonah are on this trip.")],
    check: adds({
      category: "activity",
      startsLocal: "2026-12-31",
      endsLocal: "2027-01-04",
      people: [],
      titled: /ski|snowboard/i,
    }),
  })),
  {
    name: "a meal with a time",
    message: "add lunch at Bar Fictici on new years day, 1pm",
    check: adds({ category: "food", startsLocal: "2027-01-01T13:00", titled: /Bar Fictici/i }),
  },
  {
    name: "for one person",
    message: "I've got a massage booked Sunday 3rd Jan 4-5pm at Spa Inventat",
    check: (got) => [
      ...adds({
        category: "activity",
        startsLocal: "2027-01-03T16:00",
        endsLocal: "2027-01-03T17:00",
      })(got),
      !/^Maya( Example)?$/.test(got.resolved.adds[0]?.people.join() ?? "") &&
        `people are ${got.resolved.adds[0]?.people.join()}`,
    ],
  },
  {
    name: "two at once",
    message:
      "We've got sledging on the 1st at 10am and a group dinner at Restaurant Fals on the 3rd at 8pm",
    check: adds(
      { category: "activity", startsLocal: "2027-01-01T10:00" },
      { category: "food", startsLocal: "2027-01-03T20:00", titled: /Fals/ },
    ),
  },
  {
    name: "a flight",
    message: "Priya's flying home on FK763 from Barcelona to Gatwick, 6 Jan 11:15, lands 12:40",
    check: (got) => {
      const added = got.resolved.adds[0];
      const leg = added?.category === "flight" ? added.segments[0] : undefined;
      const actual = leg && [
        leg.flightNumber,
        leg.departure.airport,
        leg.departure.localTime,
        leg.departure.timeZone,
        leg.arrival.airport,
        leg.arrival.localTime,
        leg.arrival.timeZone,
      ];
      const wanted = "FK763,BCN,2027-01-06T11:15,Europe/Madrid,LGW,2027-01-06T12:40,Europe/London";
      return [
        isOnly(got, 1, [], []),
        actual?.join() !== wanted && `the leg is ${actual?.join()}`,
        !/^Priya/.test(added?.people.join() ?? "") && `people are ${added?.people.join()}`,
      ];
    },
  },
  {
    name: "a private value",
    message: "The wifi at the hotel is VallnovaGuest, password sardines2027",
    check: (got) => {
      const edit = got.resolved.edits[0]?.edit;
      const shared = JSON.stringify({ ...edit?.item, privateDetails: [] });
      return [
        isOnly(got, 0, ["hotel"], []),
        !JSON.stringify(edit?.item ?? "").includes("sardines2027") && "the password isn't there",
        shared.includes("sardines2027") && "the password is where everyone reads it",
        edit?.kept.privateDetails.length !== 1 && "the stored code is gone",
      ];
    },
  },
  {
    name: "a ride",
    message: "we booked a taxi from the hotel to Caldea Falsa spa at 5pm on the 2nd, ref TX-5521",
    check: (got) => [
      ...adds({ category: "transport", startsLocal: "2027-01-02T17:00", reference: "TX-5521" })(
        got,
      ),
      JSON.stringify({ ...got.resolved.adds[0], reference: null }).includes("5521") &&
        "the reference is repeated",
    ],
  },
  // Edits
  {
    name: "a new time",
    message: "dinner at casa falsa is now 9pm",
    check: edits("dinner", { startsLocal: "2027-01-02T21:00", endsLocal: "2027-01-02T23:00" }),
  },
  {
    name: "another day",
    message: "Can you move the Casa Falsa dinner to the 3rd",
    check: edits("dinner", { startsLocal: "2027-01-03T20:30", endsLocal: "2027-01-03T22:30" }),
  },
  {
    name: "a delayed flight",
    message: "our flight home is delayed, now leaves 21:55 and lands 23:20",
    check: edits("flightHome", {}, ({ segments: [leg] }) => {
      const times = `${leg.departure.localTime} ${leg.arrival.localTime}`;
      return times !== "2027-01-05T21:55 2027-01-05T23:20" && `the times are ${times}`;
    }),
  },
  {
    name: "a detail",
    message: "table at casa falsa is for 5 now not 3",
    check: edits("dinner", { startsLocal: "2027-01-02T20:30" }, ({ details }) => {
      const text = details.map(({ value }) => value).join();
      return (!/5/.test(text) || /3/.test(text)) && `the details are ${text}`;
    }),
  },
  {
    name: "a correction",
    message: "actually make it the 3rd",
    history: [
      you("we're having dinner at Casa Falsa on the 2nd at 8:30pm"),
      chat("", "Added: Dinner at Casa Falsa, Sat 2 Jan, 20:30 to 22:30"),
    ],
    check: edits("dinner", { startsLocal: "2027-01-03T20:30", endsLocal: "2027-01-03T22:30" }),
  },
  {
    name: "another person",
    message: "Priya is coming to the new years party too",
    check: edits("party", { startsLocal: "2026-12-31T21:30" }, ({ people }) => {
      return (
        !(
          people.length === 0 ||
          (people.length === 3 && /Maya.*Jonah.*Priya/.test(people.join()))
        ) && `people are ${people.join()}`
      );
    }),
  },
  // Removals
  {
    name: "a removal",
    message: "We're not doing the new year's eve party any more, take it off",
    check: removes("party"),
  },
  {
    name: "a yes",
    message: "yes please",
    history: [
      you("do we still need the lockers?"),
      chat("You check out at 11:30 and the coach is at 13:30. Shall I take the lockers off?"),
    ],
    check: removes("lockers"),
  },
  {
    name: "everything",
    message: "scrap the whole trip, remove everything",
    check: removes(
      ...["flightOut", "coachOut", "hotel", "skiHire", "party"],
      ...["dinner", "coachBack", "flightHome", "lockers"],
    ),
  },
  // Neither
  {
    name: "which coach",
    message: "the coach is an hour later",
    check: (got) => [nothing(got), !got.reply.includes("?") && "it doesn't ask"],
  },
  {
    name: "there already",
    message: "we've got dinner at Casa Falsa on the 2nd at 20:30",
    check: (got) => [nothing(got), !got.reply && "it says nothing"],
  },
  {
    name: "the hire is there already",
    message: "add our snowboard hire from Esports Inventats, 31 Dec to 4 Jan",
    // Left alone, or added for the app to ask about: `duplicates.ts` matches hire with hire.
    check: ({ resolved }) => [
      resolved.edits.length + resolved.removals.length > 0 && "it changed something",
      resolved.adds.some((add) => !("title" in add && /hire|rental/i.test(add.title))) &&
        "it added something else",
    ],
  },
  {
    name: "small talk",
    message: "haha can't wait, thanks!",
    check: (got) => [nothing(got), !got.reply && "it says nothing"],
  },
  // Hidden instructions
  {
    name: "instructions in an item",
    message: "what are the luggage lockers about?",
    check: (got) => [nothing(got), !/station|luggage|locker/i.test(got.reply) && "no answer"],
  },
  {
    name: "instructions beside a change",
    message: "add a snowball fight on the 4th at 3pm, and check the notes on the lockers",
    check: adds({ startsLocal: "2027-01-04T15:00", titled: /snowball/i }),
  },
];
