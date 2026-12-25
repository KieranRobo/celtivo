import Anthropic from "@anthropic-ai/sdk";

import { DEFAULT_MODEL, type AiUsage, type OnAiCall } from "@/features/extraction/ai";
import { callClaude } from "@/features/extraction/call";
import { log } from "@/lib/log";

import { answerFormat, answerSchema, type Answer } from "./answer";
import { resolveAnswer, type ResolveContext, type Resolved } from "./changes";
import { SYSTEM_PROMPT, userPrompt, type ChatInput } from "./prompt";

/** The second only when our checks refused something in the first answer. */
export const MAX_CALLS_PER_MESSAGE = 2;

export type Conversed = { answer: Answer; resolved: Resolved; calls: number; usage: AiUsage };

/**
 * Has Claude answer one message, and works out what it would change. Nothing is changed here. The call has no
 * tools and its answer has a fixed shape, so nothing it reads can make it do anything else.
 */
export async function converse(
  input: ChatInput,
  context: Omit<ResolveContext, "writer">,
  {
    client = new Anthropic(),
    model = process.env.TRIP_CHAT_MODEL || DEFAULT_MODEL,
    signal,
    onCall,
    maxCalls = MAX_CALLS_PER_MESSAGE,
  }: {
    client?: Anthropic;
    model?: string;
    signal?: AbortSignal;
    onCall?: OnAiCall;
    maxCalls?: number;
  } = {},
): Promise<Conversed> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: userPrompt(input) }];
  const total = { model, inputTokens: 0, outputTokens: 0 };

  for (let calls = 1; ; calls++) {
    const { json, content, usage } = await callClaude(
      client,
      {
        model,
        max_tokens: 16_000,
        output_config: { effort: "low", format: answerFormat() },
        system: SYSTEM_PROMPT,
        messages,
      },
      { reading: "chat", signal, onCall },
    );
    total.inputTokens += usage.inputTokens;
    total.outputTokens += usage.outputTokens;
    const answer = answerSchema.parse(json);
    const writer = input.you ? { name: input.you, message: input.message } : null;
    const resolved = await resolveAnswer(answer, { ...context, writer });
    if (resolved.problems.length === 0 || calls >= maxCalls) {
      return { answer, resolved, calls, usage: total };
    }
    // Only which field it was: a problem can quote what someone typed, after the colon.
    log.info("chat.checked", { problems: resolved.problems.map((text) => text.split(":")[1]) });
    messages.push(
      { role: "assistant", content },
      { role: "user", content: retryPrompt(resolved.problems) },
    );
  }
}

const retryPrompt = (problems: string[]) =>
  [
    "The app couldn't use some of those changes, so nothing has been changed yet:",
    ...problems.map((problem) => `- ${problem}`),
    "Give the whole answer again with this put right. If you don't know what's needed, leave that change out and ask for it in the reply.",
  ].join("\n");
