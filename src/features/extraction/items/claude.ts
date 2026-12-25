import Anthropic from "@anthropic-ai/sdk";

import { DEFAULT_MODEL, type AiUsage, type OnAiCall } from "../ai";
import { callClaude } from "../call";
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
    const { json, usage } = await callClaude(
      client,
      {
        model,
        max_tokens: 16_000,
        output_config: { effort: "medium", format },
        system: systemPrompt(source.type),
        messages: [{ role: "user", content: userContent(source, trip) }],
      },
      { reading: source.type, signal, onCall },
    );
    return { output: extractionSchema.parse(json), usage };
  };
}
