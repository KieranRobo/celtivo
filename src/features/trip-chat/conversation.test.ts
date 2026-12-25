import { describe, expect, it } from "vitest";

import { historyOf, keyOf, type Exchange } from "./conversation";
import type { ChatAnswer, ItemLine } from "./schema";

const line = (title: string): ItemLine => ({
  id: title,
  category: "food",
  title,
  lines: ["Sat 2 Jan, 20:30", "Somewhere"],
});
const answer = (parts: Partial<ChatAnswer>): ChatAnswer => ({
  outcome: "answered",
  reply: "",
  uses: [],
  added: [],
  cards: [],
  problems: [],
  needsName: false,
  ...parts,
});
const exchange = (message: string, parts: Partial<Exchange>): Exchange => ({
  id: message,
  message,
  answer: null,
  failure: null,
  done: {},
  ...parts,
});

describe("what goes with the next message", () => {
  it("says what came of each change, so that 'actually' and 'yes' make sense", () => {
    const [dinner, lunch, party] = ["Dinner", "Lunch", "Party"].map(line);
    const one = exchange("plans", {
      answer: answer({
        added: [dinner, lunch],
        cards: [
          { type: "remove", item: party },
          { type: "remove", item: dinner },
        ],
      }),
      done: {
        [keyOf("added", lunch)]: { state: "undone", note: "" },
        [keyOf("remove", party)]: { state: "done", note: "" },
      },
    });
    expect(historyOf([one])).toEqual([
      { from: "you", text: "plans", did: "" },
      {
        from: "chat",
        text: "",
        did: "Added: Dinner, Sat 2 Jan, 20:30. Added, then undone: Lunch, Sat 2 Jan, 20:30. Done: remove Party, Sat 2 Jan, 20:30. Offered, not tapped yet: remove Dinner, Sat 2 Jan, 20:30",
      },
    ]);
  });

  it("leaves out what got no answer, and everything but the last few", () => {
    const failed = exchange("lost", { failure: "connection" });
    const many = Array.from({ length: 8 }, (_, index) =>
      exchange(`${index}`, { answer: answer({ reply: "ok" }) }),
    );
    const history = historyOf([...many, failed]);
    expect(history).toHaveLength(10);
    expect(history[0]).toMatchObject({ from: "you", text: "3" });
  });
});
