import { describe, expect, it } from "vitest";

import { costInDollars } from "./cost";

describe("costInDollars", () => {
  it("prices one call by model and tokens", () => {
    const usage = { model: "claude-haiku-5-5", inputTokens: 4000, outputTokens: 1000 };
    expect(costInDollars(usage)).toBeCloseTo(0.0009, 9);
    expect(costInDollars({ ...usage, inputTokens: 120_000 })).toBeCloseTo(0.0625, 9);
    expect(costInDollars({ ...usage, model: "claude-unknown" })).toBeUndefined();
  });
});
