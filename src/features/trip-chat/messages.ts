import { CHAT_CALLS_PER_DAY, MAX_MESSAGE_CHARS, type ChatRefusal } from "./schema";

/** Why a message got no answer, and whether sending it again could help. */
export const FAILURES: Record<ChatRefusal | "connection", { text: string; canRetry: boolean }> = {
  connection: {
    text: "That didn't get through. Check your connection and try again.",
    canRetry: true,
  },
  "server-error": { text: "Something went wrong on our side. Please try again.", canRetry: true },
  timeout: { text: "That took too long. Please try again.", canRetry: true },
  busy: { text: "We're busy right now. Try again in a minute.", canRetry: true },
  "chat-limit": {
    text: `This trip has used its ${CHAT_CALLS_PER_DAY} chat answers for the last 24 hours. You can still use Add and Edit on the page.`,
    canRetry: true,
  },
  "no-traveller": {
    text: "The name you picked isn't on the trip any more. Pick one from the list, then try again.",
    canRetry: true,
  },
  "not-configured": { text: "The chat is switched off at the moment.", canRetry: true },
  declined: { text: "I can't answer that one. Try asking another way.", canRetry: false },
  "too-long": {
    text: `That's over ${MAX_MESSAGE_CHARS} characters. For a long booking or chat, use Add at the top of the page.`,
    canRetry: false,
  },
  invalid: { text: "Something was wrong with that message. Write it again.", canRetry: false },
  "not-found": { text: "We couldn't find this trip. Reload the page.", canRetry: false },
};
