import { expect, it } from "vitest";

import { tripDates } from "./dates";
import { flight, item, leg, stay } from "./test-items";

const hotel = stay("s", { startsLocal: "2027-06-11T15:00", endsLocal: "2027-06-14T11:00" });

it("tripDates takes the dates from flights too, and needs at least one", () => {
  const there = flight("f", [], [leg("LGW 2027-06-10", "AGP 2027-06-10")]);
  expect(tripDates([hotel, there])).toEqual({ start: "2027-06-10", end: "2027-06-14" });
  expect(tripDates([item("x")])).toBeNull();
});

it("tripDates isn't stretched by a year's insurance", () => {
  const insurance = item("i", {
    category: "other",
    startsLocal: "2027-01-01",
    endsLocal: "2027-12-31",
  });
  expect(tripDates([hotel, insurance])).toEqual({ start: "2027-06-11", end: "2027-06-14" });
});
