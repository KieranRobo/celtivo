import { tagLog } from "@/lib/log";

import type { UndoOutcome, WhoOutcome } from "./schema";

const STATUS: Record<(WhoOutcome | UndoOutcome)["outcome"], number> = {
  saved: 200,
  undone: 200,
  invalid: 400,
  "no-traveller": 403,
  "not-found": 404,
  changed: 409,
  "not-going": 409,
};

export function replyWith(result: WhoOutcome | UndoOutcome) {
  const status = STATUS[result.outcome];
  if (status >= 400) tagLog({ refused: result.outcome });
  return Response.json(result, { status, headers: { "Cache-Control": "no-store" } });
}
