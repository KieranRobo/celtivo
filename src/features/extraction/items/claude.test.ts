// @vitest-environment node
import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

import { PermanentExtractionError } from "../ai";
import { claudeItemReader } from "./claude";

const source = { type: "text", text: "Dinner?", uploadedAt: "2027-06-09T18:52" } as const;
const empty = { parts: [], flights: [], items: [], uncertain: [] };

function readerFor(response: { stop_reason: string; text: string }) {
  const create = vi.fn(async () => ({
    stop_reason: response.stop_reason,
    stop_details: null,
    content: [
      { type: "thinking", thinking: "" },
      { type: "text", text: response.text },
    ],
    usage: { input_tokens: 10, output_tokens: 5 },
  }));
  const client = { messages: { create } } as unknown as Anthropic;
  return claudeItemReader(client, "claude-haiku-5-5");
}

describe("claudeItemReader", () => {
  it("returns the parsed answer and what it used", async () => {
    const read = readerFor({ stop_reason: "end_turn", text: JSON.stringify(empty) });
    expect(await read(source)).toEqual({
      output: empty,
      usage: { model: "claude-haiku-5-5", inputTokens: 10, outputTokens: 5 },
    });
  });

  it("treats a refusal as final, even with half an answer", async () => {
    const read = readerFor({ stop_reason: "refusal", text: '{"parts":[' });
    await expect(read(source)).rejects.toBeInstanceOf(PermanentExtractionError);
  });

  it("reports the tokens of an answer it can't use", async () => {
    for (const response of [
      { stop_reason: "refusal", text: "" },
      { stop_reason: "max_tokens", text: '{"parts":[' },
      { stop_reason: "end_turn", text: "not JSON" },
    ]) {
      const onCall = vi.fn();
      await expect(readerFor(response)(source, undefined, onCall)).rejects.toThrow();
      expect(onCall).toHaveBeenCalledExactlyOnceWith({
        model: "claude-haiku-5-5",
        inputTokens: 10,
        outputTokens: 5,
      });
    }
  });

  it("reports an answer that was cut off", async () => {
    const read = readerFor({ stop_reason: "max_tokens", text: '{"parts":[' });
    await expect(read(source)).rejects.toThrow("cut off (max_tokens)");
  });
});
