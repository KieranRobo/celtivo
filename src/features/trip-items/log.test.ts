// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GeneralItem } from "@/features/extraction/items/schema";
import { toReviewItem } from "@/features/uploads/review";

import { editedFields, logItems } from "./log";

const stay: GeneralItem = {
  category: "stay",
  kind: "hotel",
  title: "Hotel Sol",
  summary: "Two nights",
  provider: "Booking.com",
  reference: "BO8I1Q",
  location: "Calle Larios 4",
  endLocation: null,
  startsLocal: "2027-06-11",
  endsLocal: null,
  timeZone: "Europe/Madrid",
  endTimeZone: null,
  startsAt: null,
  endsAt: null,
  people: ["Sam Doyle"],
  details: [],
  privateDetails: [{ label: "Door code", value: "7714" }],
  price: { minor: 38450, currency: "EUR" },
  path: "ai",
  issues: ['end: can\'t use "BO8I1Q 7714 €384.50 soon"'],
};

const lines: string[] = [];
beforeEach(() => {
  lines.length = 0;
  vi.spyOn(console, "info").mockImplementation((line: string) => void lines.push(line));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const PRIVATE = /BO8I1Q|7714|384|Sam/;

describe("logItems", () => {
  it("says which fields were read, and nothing they say", () => {
    logItems("item.read", [stay], () => ({ item: "id1" }));
    expect(lines).toEqual([
      "item.read item=id1 category=stay path=ai has=provider,reference,people,price,location,start,time_zone,private_details lacks=details,end issues=end",
    ]);
  });

  it("adds content with LOG_CONTENT=on, but never private values", () => {
    vi.stubEnv("LOG_CONTENT", "on");
    // Another item's code can turn up in this one's text.
    logItems("item.read", [{ ...stay, title: "Hotel Sol 7714" }, stay], () => ({}));
    expect(lines[1]).toContain('title="Hotel Sol" location="Calle Larios 4" starts=2027-06-11');
    expect(lines[0]).toContain("soon");
    for (const line of lines) expect(line).not.toMatch(PRIVATE);
  });
});

describe("editedFields", () => {
  const dinner = { ...stay, category: "food" as const, title: "Dinner", startsLocal: null };
  const read = [stay, dinner].map(toReviewItem);

  it("finds nothing when the items come back as they were", () => {
    expect(editedFields(read, structuredClone(read))).toEqual([]);
  });

  it("names what changed, even when an item was left out", () => {
    const sent = { ...toReviewItem(dinner), startsLocal: "2027-06-12T20:00" };
    expect(editedFields(read, [sent])).toEqual(["startsLocal"]);
  });
});
