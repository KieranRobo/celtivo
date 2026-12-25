import { describe, expect, it } from "vitest";

import { isEveryone, travellerNamed, whoFor } from "./people";

describe("travellerNamed", () => {
  const travellers = ["Sam", "Jimmy", "José Byrne", "Ana P", "Ana M"];

  it("finds the one traveller a name can be", () => {
    expect(travellerNamed("SMITH/SAM MR", travellers)).toBe("Sam");
    expect(travellerNamed("Jose Byrne", travellers)).toBe("José Byrne");
  });

  it("never guesses", () => {
    expect(travellerNamed("James Example", travellers)).toBeNull(); // Jimmy, perhaps.
    expect(travellerNamed("S Smith", travellers)).toBeNull();
    expect(travellerNamed("Ana", travellers)).toBeNull();
    expect(travellerNamed("José Murphy", travellers)).toBeNull();
  });
});

describe("whoFor", () => {
  const travellers = ["Sam", "Jimmy", "Priya"];

  it("says nothing for the whole group, whatever they call themselves", () => {
    expect(whoFor(["Sam Smith", "James Example", "Priya Example"], travellers)).toBeNull();
    expect(whoFor([], travellers)).toBeNull();
  });

  it("uses the group's names where it can, and the booking's where it can't", () => {
    expect(whoFor(["SMITH/SAM MR", "EXAMPLE/JAMES MR"], travellers)).toBe("Sam, James Example");
    expect(whoFor(["Sam Smith"])).toBe("Sam Smith");
  });

  it("doesn't call two people by one name", () => {
    expect(whoFor(["Sam Smith", "Sam Jones"], travellers)).toBe("Sam Smith, Sam Jones");
  });
});

it("needs someone it knows before calling a booking everyone's", () => {
  expect(isEveryone(["Sam Smith"], ["Kieran"])).toBe(false);
  expect(isEveryone(["Sam Smith", "Sam"], ["Sam", "Priya"])).toBe(false);
  expect(isEveryone(["Sam Smith"], [])).toBe(false);
});
