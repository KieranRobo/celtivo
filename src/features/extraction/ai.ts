export const DEFAULT_MODEL = "claude-haiku-5-5";

export type AiUsage = { model: string; inputTokens: number; outputTokens: number };

/**
 * Told about every Claude call that reported its tokens, before the answer is checked, so calls
 * that are paid for but unusable (a refusal, a cut-off answer) still get counted.
 */
export type OnAiCall = (usage: AiUsage) => Promise<void> | void;

/** Raised for results a retry won't change (a refusal), so the job fails the email at once. */
export class PermanentExtractionError extends Error {}
