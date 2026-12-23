import type { AiUsage } from "./ai";

/** Dollars per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing. */
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5-6": { input: 4, output: 20 },
};

/** Haiku 5.5 costs five times as much for a request with more input than this. */
const HAIKU_LONG_PROMPT = 100_000;

/** What some Claude calls of the same size cost in dollars; undefined for an unlisted model. */
export function costInDollars(usage: AiUsage, calls = 1): number | undefined {
  const price = PRICES[usage.model];
  if (!price) return undefined;
  const isLong =
    usage.model === "claude-haiku-5-5" && usage.inputTokens / calls > HAIKU_LONG_PROMPT;
  const base = (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
  return isLong ? base * 5 : base;
}
