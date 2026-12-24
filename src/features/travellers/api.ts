import type { Traveller, TravellerRefusal } from "./schema";

/** The server turned a change down, with a message to show. */
export class TravellerRefused extends Error {}

const MESSAGES: Record<TravellerRefusal, string> = {
  invalid: "Enter a name of up to 40 characters.",
  "name-taken": "That name is already on the list. Add an initial to tell them apart.",
  full: "This trip can't take any more people.",
  "not-found": "They're not on this trip any more. Reload the page to see the latest list.",
};

const urlFor = (slug: string, path = "") =>
  `/api/trips/${encodeURIComponent(slug)}/travellers${path}`;

export async function addTraveller(slug: string, name: string): Promise<Traveller> {
  return (await send(urlFor(slug), "POST", { name })).json();
}

export async function renameTraveller(slug: string, id: string, name: string): Promise<Traveller> {
  return (await send(urlFor(slug, `/${id}`), "PATCH", { name })).json();
}

export async function removeTraveller(slug: string, id: string): Promise<void> {
  await send(urlFor(slug, `/${id}`), "DELETE");
}

async function send(url: string, method: string, body?: { name: string }): Promise<Response> {
  const response = await fetch(url, {
    method,
    ...(body && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  if (response.ok) return response;
  const answer: { error?: TravellerRefusal } = await response.json().catch(() => ({}));
  throw new TravellerRefused(
    (answer.error && MESSAGES[answer.error]) ?? "That didn't save. Try again in a moment.",
  );
}

/** What to tell someone whose change failed. */
export const errorMessage = (error: Error) =>
  error instanceof TravellerRefused
    ? error.message
    : "That didn't get through. Check your connection and try again.";
