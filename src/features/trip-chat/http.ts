import { tagLog } from "@/lib/log";

import type { AddOutcome, ChatAnswer, ChatRefusal } from "./schema";

const STATUS: Record<ChatRefusal, number> = {
  "not-found": 404,
  invalid: 400,
  "too-long": 413,
  "no-traveller": 403,
  "chat-limit": 429,
  busy: 503,
  "not-configured": 503,
  declined: 422,
  timeout: 503,
  "server-error": 500,
};

/** TRIP_CHAT=off hides the chat and turns its endpoints off. */
export const isChatOn = () => process.env.TRIP_CHAT !== "off";

/** Nothing on the way may keep what a trip says. */
export function reply(result: ChatAnswer | AddOutcome | ChatRefusal) {
  const headers = { "Cache-Control": "no-store" };
  if (typeof result === "string") {
    tagLog({ refused: result });
    return Response.json({ error: result }, { status: STATUS[result], headers });
  }
  return Response.json(result, { status: result.outcome === "duplicates" ? 409 : 200, headers });
}
