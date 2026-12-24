import { describe, expect, it } from "vitest";

import { createTripSchema } from "./schema";

const parse = (change: object = {}) =>
  createTripSchema.safeParse({ name: "Ski Trip 2027", you: "Kieran", others: [], ...change });

describe("createTripSchema", () => {
  it("accepts a trip with only its organiser", () => {
    expect(parse().success).toBe(true);
  });

  it("rejects a blank trip name", () => {
    expect(parse({ name: "   " }).error?.issues[0]?.message).toBe("Give the trip a name");
  });

  it("tidies names, and needs the organiser's", () => {
    expect(parse({ others: ["  Mary   Jo "] }).data?.others).toEqual(["Mary Jo"]);
    expect(parse({ you: " " }).error?.issues[0]?.path).toEqual(["you"]);
  });

  it("rejects a repeated name, whatever its case", () => {
    expect(parse({ others: ["Sam", "kieran "] }).error?.issues[0]).toMatchObject({
      path: ["others"],
      message: "kieran is there twice. Add an initial to tell them apart.",
    });
  });
});
