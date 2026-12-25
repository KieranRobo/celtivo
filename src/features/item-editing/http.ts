import type { z } from "zod";

import { readUpTo } from "@/features/uploads/input";
import { tagLog } from "@/lib/log";

import type { AcceptOutcome, DeleteOutcome, RestoreOutcome, SaveOutcome } from "./schema";

type Outcome = SaveOutcome | AcceptOutcome | DeleteOutcome | RestoreOutcome;

const MAX_BYTES = 256 * 1024;

const STATUS: Record<Outcome["outcome"], number> = {
  saved: 200,
  accepted: 200,
  restored: 200,
  deleted: 200,
  invalid: 400,
  "no-traveller": 403,
  "not-found": 404,
  changed: 409,
  "not-going": 409,
  "check-fields": 422,
};

/** Answers with how a change went. Nothing on the way may keep what a trip says. */
export function replyWith(result: Outcome, status = STATUS[result.outcome]) {
  if (status >= 400) {
    tagLog({
      refused: result.outcome,
      // A problem can quote the value it's about, after the colon.
      problems:
        result.outcome === "check-fields"
          ? result.problems.map((problem) => problem.split(":")[0])
          : null,
    });
  }
  return Response.json(result, { status, headers: { "Cache-Control": "no-store" } });
}

/** The request's body, or null when it's too large or isn't what the form sends. */
export async function parseBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.infer<T> | null> {
  const body = await readUpTo(request, MAX_BYTES);
  try {
    return body && (schema.safeParse(JSON.parse(new TextDecoder().decode(body))).data ?? null);
  } catch {
    return null;
  }
}
