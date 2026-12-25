import type {
  Acceptance,
  AcceptOutcome,
  DeleteOutcome,
  EditView,
  ItemEdit,
  RestoreOutcome,
  SaveOutcome,
} from "./schema";

const urlFor = (slug: string, id: string, path = "") =>
  `/api/trips/${encodeURIComponent(slug)}/items/${id}${path}`;

/** An item for its form, or null when it isn't on the trip any more. */
export async function fetchItem(slug: string, id: string): Promise<EditView | null> {
  const response = await fetch(urlFor(slug, id), { cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Couldn't load the item: ${response.status}`);
  return response.json();
}

export const saveItem = (slug: string, id: string, travellerId: string, edit: ItemEdit) =>
  send<SaveOutcome>("PATCH", urlFor(slug, id), { travellerId, ...edit });

export const acceptItem = (slug: string, id: string, travellerId: string, accept: Acceptance) =>
  send<AcceptOutcome>("POST", urlFor(slug, id, "/accept"), { travellerId, ...accept });

export const deleteItem = (slug: string, id: string, travellerId: string) =>
  send<DeleteOutcome>("DELETE", urlFor(slug, id), { travellerId });

export const restoreItem = (slug: string, id: string, travellerId: string) =>
  send<RestoreOutcome>("POST", urlFor(slug, id, "/restore"), { travellerId });

/** Any refusal is an outcome. What's thrown is a lost connection, or something wrong on our side. */
async function send<T extends { outcome: string }>(method: string, url: string, body: object) {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const answer: Partial<T> = await response.json();
  if (!answer.outcome) throw new Error("The change didn't go through");
  return answer as T;
}
