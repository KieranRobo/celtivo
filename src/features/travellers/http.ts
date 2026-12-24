import type { Traveller, TravellerRefusal } from "./schema";

const STATUS: Record<TravellerRefusal, number> = {
  invalid: 400,
  "name-taken": 409,
  full: 409,
  "not-found": 404,
};

/** Answers with the traveller, or with why the change was refused. */
export const replyWith = (result: Traveller | TravellerRefusal, status = 200) =>
  typeof result === "string"
    ? Response.json({ error: result }, { status: STATUS[result] })
    : Response.json(result, { status });
