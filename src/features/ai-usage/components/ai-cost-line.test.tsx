import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AiCostLine, formatDollars } from "./ai-cost-line";

const text = (spend: Parameters<typeof AiCostLine>[0]["spend"]) =>
  render(<AiCostLine spend={spend} />).container.textContent;

describe("AiCostLine", () => {
  it("says what the trip has cost", () => {
    expect(
      text({ dollars: 0.0042, emailsRead: 1, uploadsRead: 0, chatCalls: 0, unpricedModels: [] }),
    ).toBe("AI cost so far: $0.0042 (1 email and 0 uploads read)");
  });

  it("counts the chat once it's been used", () => {
    const spend = { dollars: 0.0042, emailsRead: 1, uploadsRead: 0, unpricedModels: [] };
    expect(text({ ...spend, chatCalls: 3 })).toBe(
      "AI cost so far: $0.0042 (1 email and 0 uploads read, 3 chat calls)",
    );
  });

  it("says so when a model has no known price", () => {
    expect(
      text({
        dollars: 0.0042,
        emailsRead: 5,
        uploadsRead: 1,
        chatCalls: 0,
        unpricedModels: ["claude-new-1"],
      }),
    ).toBe(
      "AI cost so far: at least $0.0042 (5 emails and 1 upload read). Incomplete: no known price for claude-new-1",
    );
  });
});

describe("formatDollars", () => {
  it("never shows a real cost as zero", () => {
    expect([0, 0.0000004, 0.00031, 0.00088, 0.0042, 0.07, 12.5].map(formatDollars)).toEqual([
      "$0.0000",
      "$0.0000004",
      "$0.00031",
      "$0.00088",
      "$0.0042",
      "$0.0700",
      "$12.5000",
    ]);
  });
});
