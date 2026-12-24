import Anthropic from "@anthropic-ai/sdk";

import type { AiUsage, OnAiCall } from "@/features/extraction/ai";

import { checkPlan, type CheckedPlan } from "./check";
import { planPrompt, SYSTEM_PROMPT, type PlanInput } from "./prompt";
import { planFormat, rawPlanSchema } from "./schema";

const MODEL = "claude-haiku-5-5";
/** Well over the slowest plan measured, and well under the job's lock. */
const TIMEOUT_MS = 120_000;

export type ComposePage = (
  input: PlanInput,
  onCall?: OnAiCall,
) => Promise<CheckedPlan & { usage: AiUsage }>;

/**
 * Asks Claude to arrange the trip's items into a page, and checks the answer. The call has no tools
 * and its output is schema-constrained, so nothing in an item can make it do anything else.
 */
export function claudePageComposer(client = new Anthropic()): ComposePage {
  const format = planFormat();

  return async (input, onCall) => {
    const { text, restoreIds } = planPrompt(input);
    const response = await client.messages.create(
      {
        model: MODEL,
        max_tokens: 16_000,
        output_config: { effort: "low", format },
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: text }],
      },
      // The job retries, so that one run is one request and the daily limit means what it says.
      { timeout: TIMEOUT_MS, maxRetries: 0 },
    );
    const usage: AiUsage = {
      model: MODEL,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
    await onCall?.(usage);

    // Only a finished answer is sure to match the schema.
    if (response.stop_reason !== "end_turn") {
      throw new Error(`Claude didn't finish the page plan (${response.stop_reason})`);
    }
    const answer = response.content.flatMap((block) => (block.type === "text" ? block.text : []));
    const raw = rawPlanSchema.parse(JSON.parse(answer.join("")));
    const checked = checkPlan(restoreIds(raw), input.items, input.hide);
    if (checked.plan.blocks.length === 0) throw new Error("The page plan had no usable blocks");
    return { ...checked, usage };
  };
}
