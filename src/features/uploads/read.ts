import Anthropic from "@anthropic-ai/sdk";

import { logAiCall } from "@/features/ai-usage/repository";
import { PermanentExtractionError } from "@/features/extraction/ai";
import { claudeItemReader } from "@/features/extraction/items/claude";
import { extractItems } from "@/features/extraction/items/extract";
import { logItems } from "@/features/trip-items/log";
import { describeError, log, withLog } from "@/lib/log";

import type { UploadInput } from "./input";
import { finishUpload, startUpload, type Uploader } from "./repository";
import type { UploadFailure, UploadRefusal } from "./schema";

/** Reads take 1 to 15 seconds. Cloudflare gives up on a response after 100. */
const READ_TIMEOUT_SECONDS = 75;
/** Time to save the outcome after that; then a read that's still open was cut off. */
const SAVE_SECONDS = 15;

/**
 * Has Claude read an upload that's held in memory, and saves only what it found. This carries on if
 * the browser goes away. Returns why the upload was refused, or null once its outcome is saved.
 *
 * An error's message can quote the upload or the answer, so only its kind is ever logged.
 */
export const readUpload = (
  uploader: Uploader,
  trip: { destination: string | null; roughDates: string | null },
  input: UploadInput,
): Promise<UploadRefusal | null> =>
  withLog({ upload: input.id }, () => read(uploader, trip, input));

async function read(
  uploader: Uploader,
  trip: { destination: string | null; roughDates: string | null },
  { id, travellerId, source }: UploadInput,
): Promise<UploadRefusal | null> {
  const began = Date.now();
  const signal = AbortSignal.timeout(READ_TIMEOUT_SECONDS * 1000);
  const seconds = READ_TIMEOUT_SECONDS + SAVE_SECONDS;
  const started = await startUpload(uploader, {
    id,
    travellerId,
    kind: source.type,
    seconds,
  });
  if (typeof started === "string") return started;
  log.info("upload.started", {
    traveller: travellerId,
    kind: source.type,
    images: source.type === "images" ? source.images.length : null,
    bytes:
      source.type === "images"
        ? source.images.reduce((sum, { data }) => sum + data.length, 0)
        : null,
    chars: source.type === "text" ? source.text.length : null,
    max_calls: started,
  });

  try {
    const { items, uncertain, missing, calls } = await extractItems(source, {
      read: claudeItemReader(undefined, undefined, signal),
      trip: { destination: trip.destination ?? undefined, dates: trip.roughDates ?? undefined },
      onCall: (usage) =>
        logAiCall({ tripId: uploader.tripId, uploadId: id, purpose: "read_upload", usage }),
      maxCalls: started,
    });
    logItems("item.read", items, () => ({}));
    let isSaved: boolean;
    if (items.length > 0) {
      isSaved = await finishUpload(id, { status: "ready", result: { items, uncertain, missing } });
    } else if (missing.length > 0) {
      // It saw a plan but couldn't fill anything in, which isn't the same as finding none.
      isSaved = await finishUpload(id, { status: "failed", failure: "unreadable" });
    } else {
      isSaved = await finishUpload(id, { status: "empty" });
    }
    const result = {
      items: items.length,
      missing: missing.length,
      uncertain: uncertain.length,
      calls,
      ms: Date.now() - began,
    };
    if (isSaved) log.info("upload.read", result);
    // It ran past its time and was already marked as interrupted.
    else log.warn("upload.read_too_late", result);
  } catch (error) {
    const failure = signal.aborted ? "timeout" : failureOf(error);
    log.error("upload.failed", { failure, error: describeError(error), ms: Date.now() - began });
    await finishUpload(id, { status: "failed", failure });
  }
  return null;
}

function failureOf(error: unknown): UploadFailure {
  if (error instanceof PermanentExtractionError) return "unreadable";
  // A 400 is also how the API reports an empty balance, so look for the image it couldn't open.
  const isBadImage = error instanceof Anthropic.BadRequestError && /image/i.test(error.message);
  return isBadImage ? "unreadable" : "failed";
}
