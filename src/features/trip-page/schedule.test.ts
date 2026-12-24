import { describe, expect, it } from "vitest";

import { isNearTrip, nextRefresh } from "./schedule";
import { flight, item, leg, stay } from "@/features/trip-items/test-items";

const hotel = stay("s", { startsLocal: "2027-06-11T15:00", endsLocal: "2027-06-14T11:00" });
const next = (now: string, items = [hotel]) => nextRefresh(items, new Date(now))?.toISOString();

describe("nextRefresh", () => {
  it("runs daily, just after midnight at the destination, from a week before to the last day", () => {
    expect(next("2027-01-01T12:00:00Z")).toBe("2027-06-03T22:05:00.000Z");
    expect(next("2027-06-04T12:00:00Z")).toBe("2027-06-04T22:05:00.000Z");
    expect(next("2027-06-13T12:00:00Z")).toBe("2027-06-13T22:05:00.000Z");
    expect(next("2027-06-14T12:00:00Z")).toBeUndefined();
  });

  it("goes by the date there, not here", () => {
    const sydney = stay("s", { ...hotel, timeZone: "Australia/Sydney" });
    expect(next("2027-06-08T15:00:00Z", [sydney])).toBe("2027-06-09T14:05:00.000Z");
  });

  it("needs a date, and takes it from flights too", () => {
    expect(next("2027-01-01T12:00:00Z", [item("x")])).toBeUndefined();
    const there = flight("f", [], [leg("LGW 2027-06-10", "AGP 2027-06-10")]);
    expect(next("2027-01-01T12:00:00Z", [there])).toBe("2027-06-02T22:05:00.000Z");
  });

  it("isn't stretched by a year's insurance", () => {
    const insurance = item("i", {
      category: "other",
      startsLocal: "2027-01-01",
      endsLocal: "2027-12-31",
    });
    expect(next("2027-07-01T12:00:00Z", [hotel, insurance])).toBeUndefined();
  });
});

it("isNearTrip covers the same days", () => {
  const near = (now: string) => isNearTrip([hotel], new Date(now));
  expect(near("2027-06-03T12:00:00Z")).toBe(false);
  expect(near("2027-06-04T12:00:00Z")).toBe(true);
  expect(near("2027-06-14T12:00:00Z")).toBe(true);
  expect(near("2027-06-15T12:00:00Z")).toBe(false);
});
