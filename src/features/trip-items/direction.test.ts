import { describe, expect, it } from "vitest";

import { directionBetween, type Travelled } from "./direction";

const coach = (title: string, location: string | null = null, endLocation: string | null = null) =>
  ({
    category: "transport",
    kind: "coach",
    title,
    location,
    endLocation,
    airports: [],
  }) as Travelled;
const flight = (...airports: Travelled["airports"]) =>
  ({ ...coach("Fake Air flight"), category: "flight", kind: "flight", airports }) as Travelled;

/** Both ways round, as it can't matter which is asked first. */
function between(a: Travelled, b: Travelled) {
  const direction = directionBetween(a, b);
  expect(directionBetween(b, a)).toBe(direction);
  return direction;
}
const titles = (a: string, b: string) => between(coach(a), coach(b));

const OUT = "Falsobus transfer, Barcelona airport to Pas de la Casa";
const BACK = "Falsobus coach, Pas de la Casa to Barcelona Airport";

describe("from the titles", () => {
  it.each([
    [OUT, BACK],
    [OUT, "Coach from Pas de la Casa to Aeroport de Barcelona T1"],
    [OUT, "Return coach to Barcelona Airport from Pas de la Casa"],
    ["Málaga → Tarifa", "Bus from TARIFA to Malaga (return)"],
    ["Barcelona Airport to Pas de la Casa, Andorra", "Pas de la Casa → Barcelona"],
    ["Barcelona to Girona via Mataró", "Girona to Barcelona"],
  ])("knows the way back: %s / %s", (a, b) => expect(titles(a, b)).toBe("opposite"));

  it.each([
    [OUT, OUT],
    [OUT, "Coach from Barcelona Airport to Pas de la Casa"],
  ])("knows the same way: %s / %s", (a, b) => expect(titles(a, b)).toBe("same"));

  it.each([
    // Neither says which way.
    ["Falsobus transfer", "Falsobus coach"],
    ["Coach out", "Coach back"],
    // One end is missing.
    ["Coach to Barcelona Airport", "Coach to Pas de la Casa"],
    [OUT, "Coach to Barcelona Airport"],
    // Back from, or to, somewhere else.
    [OUT, "Soldeu to Barcelona Airport"],
    [OUT, "Pas de la Casa to Girona Airport"],
    // Too much alike to tell the ends apart.
    ["Barcelona Airport to Barcelona", "Barcelona to Barcelona Airport"],
    ["Terminal 1 to Terminal 2", "Terminal 2 to Terminal 1"],
    // More than one journey in a title.
    ["Barcelona to Girona and Girona to Barcelona", "Girona to Barcelona"],
  ])("doesn't guess: %s / %s", (a, b) => expect(titles(a, b)).toBe("unclear"));
});

describe("from the fields", () => {
  const out = coach("Coach", "Barcelona Airport, T1 bay 5", "Pas de la Casa, Plaça Inventada");
  const back = coach("Coach", "Pas de la Casa, main road", "Barcelona Airport, T2 station");

  it("goes by the places, whatever the exact stops", () => {
    expect(between(out, back)).toBe("opposite");
    expect(between(out, { ...out, location: "Barcelona Airport, T2" })).toBe("same");
  });

  it("puts them before the titles", () => {
    expect(between({ ...out, title: OUT }, { ...out, title: BACK })).toBe("same");
  });

  it("reads the title of an older item without both", () => {
    expect(between(out, coach(BACK, "Pas de la Casa or Barcelona Airport"))).toBe("opposite");
    // A street alone doesn't settle it, and the titles do.
    expect(between(coach(OUT, "Bay 5", "Carrer Nou 3"), coach(BACK))).toBe("opposite");
  });
});

describe("from a flight's legs", () => {
  it("compares the first airport and the last", () => {
    expect(between(flight(["LGW", "BCN"]), flight(["BCN", "LGW"]))).toBe("opposite");
    expect(between(flight(["LGW", "MAD"], ["MAD", "AGP"]), flight(["AGP", "LGW"]))).toBe(
      "opposite",
    );
    expect(between(flight(["LGW", "BCN"]), flight(["LGW", "BCN"]))).toBe("same");
  });

  it("doesn't guess for a round trip, another airport or a missing one", () => {
    const out = flight(["LGW", "BCN"]);
    expect(between(out, flight(["LGW", "BCN"], ["BCN", "LGW"]))).toBe("unclear");
    expect(between(out, flight(["BCN", "STN"]))).toBe("unclear");
    expect(between(out, flight(["BCN", null]))).toBe("unclear");
    expect(between(out, flight())).toBe("unclear");
  });
});

it("is only for journeys", () => {
  const as = (changes: Partial<Travelled>) =>
    between({ ...coach(OUT), ...changes }, { ...coach(BACK), ...changes });
  expect(as({ kind: "car rental" })).toBe("unclear");
  expect(as({ category: "activity" })).toBe("unclear");
});
