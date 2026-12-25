import { createHash } from "node:crypto";

import { describeError, log, tagLog } from "@/lib/log";

import { findTripForUpload, type Uploader } from "./repository";
import type { UploadRefusal } from "./schema";

const STATUS: Record<UploadRefusal, number> = {
  "not-found": 404,
  "no-traveller": 403,
  invalid: 400,
  "bad-type": 415,
  "too-many": 400,
  "too-large": 413,
  "upload-limit": 429,
  "ai-limit": 429,
  busy: 503,
  "not-configured": 503,
  "server-error": 500,
};

export function refuse(error: UploadRefusal) {
  tagLog({ refused: error });
  return reply({ error }, STATUS[error]);
}

/** Answers hold private details, so nothing on the way may keep them. */
export const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

type Handler = (
  uploader: Uploader,
  trip: NonNullable<Awaited<ReturnType<typeof findTripForUpload>>>,
) => Promise<Response>;

/**
 * Runs a handler for the browser holding the secret in `Authorization`, which it made up when it
 * first uploaded. We keep only a hash. A wrong secret finds nothing, the same as a wrong id.
 *
 * Database errors quote the values being saved, so nothing is left for Next to log.
 */
export async function asUploader(request: Request, slug: string, handle: Handler) {
  try {
    const secret = /^Bearer ([\w-]{43})$/.exec(request.headers.get("authorization") ?? "")?.[1];
    const trip = secret && (await findTripForUpload(slug));
    if (!trip) return refuse("not-found");
    tagLog({ trip: trip.id });
    const secretHash = createHash("sha256").update(secret).digest("hex");
    return await handle({ tripId: trip.id, secretHash }, trip);
  } catch (error) {
    log.error("upload.error", { error: describeError(error) });
    return refuse("server-error");
  }
}
