// @vitest-environment node
import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

import { hider } from "@/features/trip-items/secrets";

import { claudePageComposer } from "./claude";
import type { PlanInput } from "./prompt";
import { flight, item, leg, stay } from "@/features/trip-items/test-items";

const hotel = stay("uuid-s", {
  title: "Hotel Sol",
  summary: "Paid 384.00 EUR. Ask for BO8I1Q.",
  startsLocal: "2027-06-11T15:00",
  endsLocal: "2027-06-14T11:00",
  details: [
    { label: "Deposit", value: "€200 on arrival" },
    { label: "Keys", value: "Lockbox 7714 by the door" },
    { label: "Breakfast", value: "Included" },
  ],
});
const input: PlanInput = {
  trip: { name: "Málaga", destination: "Málaga, Spain" },
  items: [
    flight("uuid-f", ["DOYLE/JACK MR"], [leg("LGW 2027-06-11T07:10", "AGP 2027-06-11T11:00")]),
    hotel,
    item("uuid-k", { title: "Kayak" }),
  ],
  previous: null,
  now: new Date("2027-05-02T10:00:00Z"),
  hide: hider({ references: ["BO8I1Q"], privateValues: ["7714"] }),
};

function composer(text: string, stop_reason = "end_turn") {
  const create = vi.fn<(body: Anthropic.MessageCreateParamsNonStreaming) => Promise<unknown>>(
    async () => ({
      stop_reason,
      content: [{ type: "text", text }],
      usage: { input_tokens: 10, output_tokens: 5 },
    }),
  );
  const compose = claudePageComposer({ messages: { create } } as unknown as Anthropic);
  return { compose, sent: () => create.mock.calls[0][0].messages[0].content as string };
}
const answer = (blocks: unknown[]) => JSON.stringify({ headline: "Hello", blocks });
const card = { type: "card", itemId: "i3", detailLabels: [], note: null };

describe("claudePageComposer", () => {
  it("sends no reference, private detail, amount of money or database id", async () => {
    const { compose, sent } = composer(answer([card]));
    await compose(input);
    for (const secret of ["BO8I1Q", "7714", "384", "200", "uuid"]) {
      expect(sent()).not.toContain(secret);
    }
    expect(sent()).toContain("Jack Doyle has no return flight yet");
    expect(sent()).toContain("Included");
  });

  it("gives today's date only when the trip is near", async () => {
    const early = composer(answer([card]));
    await early.compose(input);
    expect(early.sent()).not.toContain("today");
    const near = composer(answer([card]));
    await near.compose({ ...input, now: new Date("2027-06-10T10:00:00Z") });
    expect(near.sent()).toContain('"today":"2027-06-10"');
  });

  it("turns its short ids back into ours, and the last plan's into short ones", async () => {
    const { compose, sent } = composer(answer([card, { ...card, itemId: "i9" }]));
    const previous = {
      headline: null,
      blocks: [{ type: "stay" as const, itemId: "uuid-s", note: "Close to the beach" }],
    };
    const { plan, leftOut, usage } = await compose({ ...input, previous });
    expect(sent()).toContain('{"type":"stay","itemId":"i2","note":"Close to the beach"}');
    expect(plan.blocks).toEqual([{ ...card, itemId: "uuid-k" }]);
    expect(leftOut).toEqual(["uuid-f", "uuid-s"]);
    expect(usage).toEqual({ model: "claude-haiku-5-5", inputTokens: 10, outputTokens: 5 });
  });

  it("counts an answer it can't use, then rejects it", async () => {
    for (const { compose } of [
      composer("not JSON"),
      composer('{"headline":"Hello"}'),
      composer(answer([{ ...card, itemId: "i9" }])),
      composer(answer([card]), "max_tokens"),
      composer("", "refusal"),
    ]) {
      const onCall = vi.fn();
      await expect(compose(input, onCall)).rejects.toThrow();
      expect(onCall).toHaveBeenCalledOnce();
    }
  });
});
