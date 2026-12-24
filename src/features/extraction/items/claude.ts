import Anthropic from "@anthropic-ai/sdk";

import { DEFAULT_MODEL, PermanentExtractionError, type AiUsage, type OnAiCall } from "../ai";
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
    const response = await client.messages.create(
      {
        model,
        max_tokens: 16_000,
        output_config: { effort: "medium", format },
        system: systemPrompt(source.type),
        messages: [{ role: "user", content: userContent(source, trip) }],
      },
      { signal },
    );
    const usage: AiUsage = {
      model,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
    await onCall?.(usage);

    // Only a finished answer is sure to match the schema, so check this before parsing.
    if (response.stop_reason === "refusal") {
      throw new PermanentExtractionError(
        `Claude declined to read this (${response.stop_details?.category ?? "no category"})`,
      );
    }
    if (response.stop_reason !== "end_turn") {
      throw new Error(`Claude's answer was cut off (${response.stop_reason})`);
    }

    const text = response.content.flatMap((block) => (block.type === "text" ? block.text : []));
    return { output: extractionSchema.parse(JSON.parse(text.join(""))), usage };
  };
}
