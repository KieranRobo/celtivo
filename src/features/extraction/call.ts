import Anthropic from "@anthropic-ai/sdk";

import { describeError, log } from "@/lib/log";
import { LoggableError } from "@/lib/loggable-error";

import { PermanentExtractionError, type AiUsage, type OnAiCall } from "./ai";
import { costInDollars } from "./cost";

/**
 * Makes one Claude call whose answer is JSON in the shape the request asks for, and logs what it cost.
 * `reading` says in the log what it was for. Tokens are reported before the answer is checked.
 */
export async function callClaude(
  client: Anthropic,
  request: Anthropic.MessageCreateParamsNonStreaming,
  { reading, signal, onCall }: { reading: string; signal?: AbortSignal; onCall?: OnAiCall },
): Promise<{ json: unknown; content: Anthropic.ContentBlock[]; usage: AiUsage }> {
  const { model } = request;
  const started = Date.now();
  const response = await client.messages.create(request, { signal }).catch((error: unknown) => {
    log.warn("claude.call_failed", {
      reading,
      model,
      ms: Date.now() - started,
      error: describeError(error),
    });
    throw error;
  });
  const usage: AiUsage = {
    model,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  };
  log.info("claude.call", {
    reading,
    model,
    in: usage.inputTokens,
    out: usage.outputTokens,
    cost: costInDollars(usage)?.toFixed(6),
    ms: Date.now() - started,
    stop: response.stop_reason,
    request: response._request_id,
  });
  await onCall?.(usage);

  // Only a finished answer is sure to match the schema, so check this before parsing.
  if (response.stop_reason === "refusal") {
    throw new PermanentExtractionError(
      `Claude declined to read this (${response.stop_details?.category ?? "no category"})`,
    );
  }
  if (response.stop_reason !== "end_turn") {
    throw new LoggableError(`Claude's answer was cut off (${response.stop_reason})`);
  }
  const text = response.content.flatMap((block) => (block.type === "text" ? block.text : []));
  return { json: JSON.parse(text.join("")), content: response.content, usage };
}
