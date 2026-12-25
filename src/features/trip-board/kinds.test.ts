import { describe, expect, it } from "vitest";

import type { TripItemCategory } from "@/features/trip-items/schema";

import { isHire, isJourney, isParty, shortName } from "./kinds";

const named = (category: TripItemCategory, kind: string, title = "") => ({ category, kind, title });

describe("isHire", () => {
  it.each([
    named("transport", "car rental"),
    named("transport", "car"),
    named("activity", "ski hire"),
    named("other", "equipment rental"),
    named("activity", "ski equipment", "Snowboard hire at Esports Inventats"),
  ])("picks up and returns $kind", (item) => expect(isHire(item)).toBe(true));

  it.each([
    named("stay", "villa rental"),
    named("other", "venue hire"),
    named("transport", "airport coach"),
    named("transport", "private car transfer"),
    named("activity", "ski lesson"),
  ])("doesn't for $kind", (item) => expect(isHire(item)).toBe(false));
});

it("tells rides from hire", () => {
  expect(isJourney(named("transport", "train"))).toBe(true);
  expect(isJourney(named("transport", "van hire"))).toBe(false);
});

it("knows a party by its name", () => {
  expect(isParty(named("other", "event", "NYE at Sala Inventada"))).toBe(true);
  expect(isParty(named("activity", "ski lesson", "Beginners"))).toBe(false);
});

it("names a ride by its kind", () => {
  expect(shortName(named("transport", "airport coach transfer"))).toBe("the coach");
  expect(shortName(named("flight", "flight"))).toBe("the flight");
  expect(shortName(named("food", "restaurant", "Bus Stop Diner"))).toBe("the next plan");
});
