import { describe, expect, it } from "vitest";

import { bookingNameKey, travellerNamed } from "./people";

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

it("remembers a name the same way however a booking writes it", () => {
  for (const name of ["SMITH/JAMES ALAN MR", "James Smith", "Mr James A. Smith"]) {
    expect(bookingNameKey(name), name).toBe("james smith");
  }
  expect(bookingNameKey("James")).toBe("james");
});
