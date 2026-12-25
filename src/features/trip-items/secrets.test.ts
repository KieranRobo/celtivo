import { describe, expect, it } from "vitest";

import { bookingNumbersIn, hideInItem, hideLikelyReferences, hider } from "./secrets";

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

describe("booking numbers nobody told us about", () => {
  const hide = hider({ references: [], privateValues: [] });

  it.each([
    ["Ticket numbers are B00000001, B00000002 and B00000003.", "Ticket numbers are [hidden]."],
    ["Ticket numbers are [hidden], B00000002 and B00000003.", "Ticket numbers are [hidden]."],
    ["Tickets: Sam B0000001, Alex B0000002", "Tickets: Sam [hidden], Alex [hidden]"],
    ["Tickets 12345678 (Sam), 12345679 (Alex)", "Tickets [hidden] (Sam), [hidden] (Alex)"],
    ["Your ticket for Sam is B00000001.", "Your ticket for Sam is [hidden]."],
    ["Ticket numbers\nB0000001\nB0000002", "Ticket numbers\n[hidden]"],
    ["Ticket no. 1234, 5678 and 9012", "Ticket no. [hidden]"],
    ["Ticket #1234", "Ticket #[hidden]"],
    ["E-ticket 125-2400000001", "E-ticket [hidden]"],
    ["eTicket number: 125 2400000001", "eTicket number: [hidden]"],
    ["Voucher PR-000-001 for the coach", "Voucher [hidden] for the coach"],
    ["Order 4839 201 176, paid", "Order [hidden], paid"],
    ["Order number: 12 34 56 78", "Order number: [hidden]"],
    ["Confirmation: AB12 CD34 EF56", "Confirmation: [hidden]"],
    ["PNR QWERTY", "PNR [hidden]"],
    ["Booking reference K7PQ2M", "Booking reference [hidden]"],
    ["Booking ref. AB1234", "Booking ref. [hidden]"],
    ["Booking.com confirmation 4839201176", "Booking.com confirmation [hidden]"],
    ["B00000001 is your ticket number", "[hidden] is your ticket number"],
    ["Show PR000001 (voucher) to the driver", "Show [hidden] (voucher) to the driver"],
    ["Booking for coach B00000001", "Booking for coach [hidden]"],
    ["Voucher PR000001, flight BA342, seat 14C", "Voucher [hidden], flight BA342, seat 14C"],
    ["Customer number 998877", "Customer number [hidden]"],
    // Spanish, Catalan, French, German and Portuguese.
    ["Números de billete: B0000001 y B0000002", "Números de billete: [hidden]"],
    ["Localizador ABCDEF", "Localizador [hidden]"],
    ["Código de reserva: K7PQ2M", "Código de reserva: [hidden]"],
    ["Nº de pedido 554433", "Nº de pedido [hidden]"],
    ["Número de bitllet B0000001 i B0000002", "Número de bitllet [hidden]"],
    ["Numéro de réservation : K7PQ2M", "Numéro de réservation : [hidden]"],
    ["Billets B0000001 et B0000002", "Billets [hidden]"],
    ["Buchungsnummer 4839201176", "Buchungsnummer [hidden]"],
    ["Ticket-Nr. B0000001 und B0000002", "Ticket-Nr. [hidden]"],
    ["Bestätigungscode: K7PQ2M", "Bestätigungscode: [hidden]"],
    ["Número da reserva: K7PQ2M", "Número da reserva: [hidden]"],
    ["Bilhetes B0000001 e B0000002", "Bilhetes [hidden]"],
  ])("hides %s", (text, expected) => expect(hide(text)).toBe(expected));

  it.each([
    "Flight BA342 and FR7052 from Terminal 5, gate B22, seats 14C and 14D",
    "Your booking is for flight U28601 on 11 June 2027",
    "Booking BA342 to Málaga",
    "Your ticket is for train 03122, coach 7, seat 21A",
    "Ticket valid on bus L20 and line 5432 from platform 12",
    "Show your ticket at bus stop 20512",
    "Voucher valid for 2 adults and 3 children until 2027-06-14",
    "Tickets: 3",
    "Number of tickets: 12",
    "3 tickets, 23kg each, 48h",
    "Booking confirmed for 11/06/2027 at 10:30",
    "Reservation 20:30, table 12",
    "Reservation at Calle Inventada 12, 29001 Málaga",
    "Reservation for Studio54",
    "Confirmation needed by 14.06.2027",
    "Collect the tickets from 221B Baker Street, London NW1 6XE",
    "Voucher exchange: Stop 4, Estació Falsa, 08013 Barcelona",
    "Booking phone: 600 000 000",
    "Reservations: 020 7946 0000",
    "Reservas: 900 000 000",
    "Phone for booking changes +34 600 000 000",
    "Réservation : 01 23 45 67 89",
    "Tickets and questions: call 600000000",
    "Ticket desk +34 93 000 00 00, room 1204",
    "Voucher worth 10000 JPY",
    "Booking for the 2027-28 season",
    "Order at the bar. 08001 Barcelona",
    "Reference point: the fountain, door 5",
    "Booking office: AD500 Andorra la Vella",
    "Confirmation by phone 24 hours before: 600 000 000",
    "Ski pass: 6 days, 210 km of runs",
    "In order to board, be there 45 minutes before",
    "TICKET REQUIRED ON BOARD",
  ])("leaves %s", (text) => expect(hide(text)).toBe(text));

  it("goes by a detail's label, and drops one that's left with nothing to say", () => {
    const item = {
      provider: null,
      details: [
        { label: "Voucher", value: "PR000001" },
        { label: "Door code", value: "[hidden]" },
        { label: "Ticket numbers", value: "B0000001 and B0000002" },
        { label: "Bono", value: "PR000001: show it to the driver" },
        { label: "Flight", value: "BA342" },
        { label: "Seats", value: "14C, 14D" },
        { label: "Bus stop", value: "20512" },
        { label: "Tickets", value: "3 adults" },
        { label: "Booking phone", value: "600000000" },
        { label: "Postcode", value: "29001" },
      ],
    };
    expect(hideInItem(item, hide).details).toEqual([
      { label: "Bono", value: "[hidden]: show it to the driver" },
      ...item.details.slice(4),
    ]);
    expect(bookingNumbersIn(item).map(({ value }) => value)).toEqual([
      "PR000001",
      "B0000001",
      "B0000002",
    ]);
  });

  it("hides the rest of a series from one known ticket, without a label", () => {
    const hide = hider({ references: ["B00000001"], privateValues: [] });
    expect(hide("Sam B00000002, Alex B00000013, bus B2")).toBe(
      "Sam [hidden], Alex [hidden], bus B2",
    );
  });

  it("is quick on long text with nothing to find", () => {
    const began = performance.now();
    hide("ticket 1a-b_c ".repeat(1_000) + "a".repeat(20_000) + "-.".repeat(5_000));
    expect(performance.now() - began).toBeLessThan(2_000);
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
