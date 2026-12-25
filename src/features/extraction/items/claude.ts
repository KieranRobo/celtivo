import Anthropic from "@anthropic-ai/sdk";

import { log, describeError } from "@/lib/log";
import { LoggableError } from "@/lib/loggable-error";

import { DEFAULT_MODEL, PermanentExtractionError, type AiUsage, type OnAiCall } from "../ai";
import { costInDollars } from "../cost";
import { systemPrompt, userContent, type ExtractionSource, type TripContext } from "./prompt";
import { extractionFormat, extractionSchema, type RawExtraction } from "./schema";

export type ReadItems = (
  source: ExtractionSource,
  trip?: TripContext,
  onCall?: OnAiCall,
) => Promise<{ output: RawExtraction; usage: AiUsage }>;

/**
 * Asks Claude for every trip item in an email, some images or pasted text. The call has no
 * tools and its output is schema-constrained, so nothing it reads can make it do anything else.
 */
export function claudeItemReader(
  client = new Anthropic(),
  model = process.env.EXTRACTION_MODEL || DEFAULT_MODEL,
  /** Stops a call that's still running, retries included. */
  signal?: AbortSignal,
): ReadItems {
  const format = extractionFormat();

  return async (source, trip, onCall) => {
    const started = Date.now();
    const response = await client.messages
      .create(
        {
          model,
          max_tokens: 16_000,
          output_config: { effort: "medium", format },
          system: systemPrompt(source.type),
          messages: [{ role: "user", content: userContent(source, trip) }],
        },
        { signal },
      )
      .catch((error: unknown) => {
        log.warn("claude.call_failed", {
          reading: source.type,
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
      reading: source.type,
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
    return { output: extractionSchema.parse(JSON.parse(text.join(""))), usage };
  };
}
