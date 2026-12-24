import { describe, expect, it } from "vitest";

import { hideLikelyReferences, hider } from "./secrets";

describe("hider", () => {
  it("hides a reference however it's spaced, but not inside a longer number", () => {
    const hide = hider({ references: ["4839201176", "CC-88213"], privateValues: [] });
    expect(hide("Ref 4839 201 176, or cc88213.")).toBe("Ref [hidden], or [hidden].");
    expect(hide("Call +34 4839201176000")).toBe("Call +34 4839201176000");
  });

  it("hides a reference with no digits only as printed", () => {
    const hide = hider({ references: ["QWERTY"], privateValues: [] });
    expect(hide("Booking QWERTY, qwerty keyboard")).toBe("Booking [hidden], qwerty keyboard");
  });

  it("hides door codes and passwords, whole or in part", () => {
    const hide = hider({
      references: [],
      privateValues: ["CasaAzul / sardinas2027", "4482", "olivetree"],
    });
    expect(hide("Code 4482, wifi sardinas2027 or olivetree, June 2027")).toBe(
      "Code [hidden], wifi [hidden] or [hidden], June 2027",
    );
  });

  it("hides a price in any common format", () => {
    const hide = hider({
      references: [],
      privateValues: [],
      prices: [
        { minor: 131240, currency: "GBP" },
        { minor: 38400, currency: "EUR" },
      ],
    });
    for (const price of ["£1,312.40", "GBP 1312.40", "1312.40", "1.312,40 GBP"]) {
      expect(hide(`Paid ${price}.`)).toBe("Paid [hidden].");
    }
    expect(hide("€384, 384.00 EUR")).toBe("[hidden], [hidden]");
    expect(hide("Room 384, €3840, excess €1,384")).toBe("Room 384, €3840, excess €1,384");
  });
});

describe("hideLikelyReferences", () => {
  it.each([
    ["Your booking K7PQ2M is confirmed", "Your booking [hidden] is confirmed"],
    ["Rental confirmation CC-88213", "Rental confirmation [hidden]"],
    ["Booking ref: QWERTY", "Booking ref: [hidden]"],
    ["Fwd: Booking confirmed: Hotel Sol Malaga", "Fwd: Booking confirmed: Hotel Sol Malaga"],
    ["Flights from £29 on 2027-06-11", "Flights from £29 on 2027-06-11"],
  ])("%s", (subject, expected) => expect(hideLikelyReferences(subject)).toBe(expected));
});
