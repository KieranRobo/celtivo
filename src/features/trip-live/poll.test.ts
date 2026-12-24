import { describe, expect, it } from "vitest";

import { pollDelay } from "./poll";

const idle = { fingerprint: "a", reading: 0, isArranging: false };

describe("pollDelay", () => {
  it("is quick only while there's work", () => {
    expect(pollDelay(undefined, 0)).toBe(15_000);
    expect(pollDelay(idle, 0)).toBe(15_000);
    expect(pollDelay({ ...idle, reading: 1 }, 0)).toBe(3_000);
    expect(pollDelay({ ...idle, isArranging: true }, 0)).toBe(3_000);
  });

  it("slows down after repeated errors, whatever the last answer said", () => {
    const working = { ...idle, reading: 1 };
    expect([1, 2, 3, 4, 5, 6, 50].map((failures) => pollDelay(working, failures) / 1000)).toEqual([
      15, 30, 60, 120, 240, 240, 240,
    ]);
  });
});
