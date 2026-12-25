import { LoggableError } from "@/lib/loggable-error";

export const DEFAULT_MODEL = "claude-haiku-5-5";

/** Most Claude calls one read makes: the second only when a listed plan came back missing. */
export const MAX_CALLS_PER_READ = 2;

export type AiUsage = { model: string; inputTokens: number; outputTokens: number };

/**
 * Told about every Claude call that reported its tokens, before the answer is checked, so calls
 * that are paid for but unusable (a refusal, a cut-off answer) still get counted.
 */
export type OnAiCall = (usage: AiUsage) => Promise<void> | void;

/** Raised for results a retry won't change (a refusal), so there's no point trying again. */
export class PermanentExtractionError extends LoggableError {}
