import type { AddOutcome, AddRequest, ChatAnswer, ChatRefusal, ChatRequest } from "./schema";

/** The server turned a message away, and said why. */
export class ChatRefused extends Error {
  constructor(readonly reason: ChatRefusal) {
    super(reason);
  }
}

const urlFor = (slug: string, path = "") => `/api/trips/${encodeURIComponent(slug)}/chat${path}`;

/** Sends a message and waits for the answer. Any error but ChatRefused is a lost connection. */
export const sendMessage = (slug: string, request: ChatRequest) =>
  post<ChatAnswer>(urlFor(slug), request);

export const addAnyway = (slug: string, request: AddRequest) =>
  post<AddOutcome>(urlFor(slug, "/add"), request);

async function post<T extends { outcome: string }>(url: string, body: object): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const answer: Partial<T> & { error?: ChatRefusal } = await response.json();
  if (answer.error) throw new ChatRefused(answer.error);
  if (!answer.outcome) throw new Error("No answer");
  return answer as T;
}
