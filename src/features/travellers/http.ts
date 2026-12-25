import { tagLog } from "@/lib/log";

import type { Traveller, TravellerRefusal } from "./schema";

const STATUS: Record<TravellerRefusal, number> = {
  invalid: 400,
  "name-taken": 409,
  full: 409,
  "not-found": 404,
};

/** Answers with the traveller, or with why the change was refused. */
export function replyWith(result: Traveller | TravellerRefusal, status = 200) {
  if (typeof result !== "string") return Response.json(result, { status });
  tagLog({ refused: result });
  return Response.json({ error: result }, { status: STATUS[result] });
}
