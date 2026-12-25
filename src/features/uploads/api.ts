import type { WhoAnswer } from "@/features/whos-on/schema";

import type { ConfirmOutcome, PendingUpload, ReviewEntry, UploadRefusal } from "./schema";
import { ensureSecret, savedSecret } from "./secret";

/** What's being uploaded, held by the open page so it can be sent again. */
export type UploadDraft = { type: "images"; images: Blob[] } | { type: "text"; text: string };

/** The server turned the upload away, and said why. */
export class UploadRefused extends Error {
  constructor(readonly reason: UploadRefusal) {
    super(reason);
  }
}

const urlFor = (slug: string, path = "") => `/api/trips/${encodeURIComponent(slug)}/uploads${path}`;

/** This browser's uploads that are being read or waiting to be confirmed. */
export async function fetchUploads(slug: string): Promise<PendingUpload[]> {
  const secret = savedSecret(slug);
  // A browser that never uploaded has nothing to ask for.
  if (!secret) return [];
  const response = await fetch(urlFor(slug), { headers: bearer(secret) });
  return (await answer<{ uploads: PendingUpload[] }>(response)).uploads;
}

/** Sends an upload and waits while it's read. Any error but UploadRefused is a lost connection. */
export async function sendUpload(
  slug: string,
  id: string,
  travellerId: string,
  draft: UploadDraft,
) {
  const form = new FormData();
  form.set("id", id);
  form.set("travellerId", travellerId);
  form.set("uploadedAt", localTime(new Date()));
  if (draft.type === "text") form.set("text", draft.text);
  // The file names stay here too: they can hold a date or a place.
  else for (const image of draft.images) form.append("images", image, "image.jpg");

  const response = await fetch(urlFor(slug), {
    method: "POST",
    headers: bearer(ensureSecret(slug)),
    body: form,
  });
  return (await answer<{ uploads: PendingUpload[] }>(response)).uploads;
}

export async function discardUpload(slug: string, id: string) {
  const response = await fetch(urlFor(slug, `/${id}`), {
    method: "DELETE",
    headers: bearer(ensureSecret(slug)),
  });
  if (!response.ok) throw new Error("Couldn't discard the upload");
}

export async function confirmUpload(
  slug: string,
  id: string,
  entries: (ReviewEntry & { who: WhoAnswer })[],
): Promise<ConfirmOutcome> {
  const response = await fetch(urlFor(slug, `/${id}/confirm`), {
    method: "POST",
    headers: { ...bearer(ensureSecret(slug)), "Content-Type": "application/json" },
    body: JSON.stringify({
      entries: entries.map(({ item, matches, who }) => ({
        item,
        who,
        notSameAs: matches.map((match) => match.id),
      })),
    }),
  });
  const body: Partial<ConfirmOutcome> = await response.json();
  if (!body.outcome) throw new Error("Couldn't add the items");
  return body as ConfirmOutcome;
}

const bearer = (secret: string) => ({ Authorization: `Bearer ${secret}` });

async function answer<T>(response: Response): Promise<T> {
  if (response.ok) return response.json();
  const { error } = await response.json();
  throw new UploadRefused(error);
}

/** "2027-05-02T22:14" on this device's clock. */
export function localTime(date: Date): string {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 16);
}
