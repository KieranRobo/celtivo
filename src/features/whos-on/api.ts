import type { UndoOutcome, WhoChange, WhoOutcome, WhoUndo } from "./schema";

const urlFor = (slug: string, path = "") => `/api/trips/${encodeURIComponent(slug)}/who${path}`;

export const saveWho = (slug: string, travellerId: string, change: WhoChange) =>
  send<WhoOutcome>(urlFor(slug), { travellerId, ...change });

export const undoWho = (slug: string, travellerId: string, undo: WhoUndo) =>
  send<UndoOutcome>(urlFor(slug, "/undo"), { travellerId, ...undo });

/** Any refusal is an outcome. What's thrown is a lost connection, or something wrong on our side. */
async function send<T extends { outcome: string }>(url: string, body: object) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const answer: Partial<T> = await response.json();
  if (!answer.outcome) throw new Error("The change didn't go through");
  return answer as T;
}
