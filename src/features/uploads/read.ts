import Anthropic from "@anthropic-ai/sdk";

import { logAiCall } from "@/features/ai-usage/repository";
import { PermanentExtractionError } from "@/features/extraction/ai";
import { claudeItemReader } from "@/features/extraction/items/claude";
import { extractItems } from "@/features/extraction/items/extract";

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
export async function readUpload(
  uploader: Uploader,
  trip: { destination: string | null; roughDates: string | null },
  { id, travellerId, source }: UploadInput,
): Promise<UploadRefusal | null> {
  const signal = AbortSignal.timeout(READ_TIMEOUT_SECONDS * 1000);
  const seconds = READ_TIMEOUT_SECONDS + SAVE_SECONDS;
  const started = await startUpload(uploader, {
    id,
    travellerId,
    kind: source.type,
    seconds,
  });
  if (typeof started === "string") return started;

  try {
    const { items, uncertain, missing, usage, calls } = await extractItems(source, {
      read: claudeItemReader(undefined, undefined, signal),
      trip: { destination: trip.destination ?? undefined, dates: trip.roughDates ?? undefined },
      onCall: (usage) =>
        logAiCall({ tripId: uploader.tripId, uploadId: id, purpose: "read_upload", usage }),
      maxCalls: started,
    });
    if (items.length > 0) {
      await finishUpload(id, { status: "ready", result: { items, uncertain, missing } });
    } else if (missing.length > 0) {
      // It saw a plan but couldn't fill anything in, which isn't the same as finding none.
      await finishUpload(id, { status: "failed", failure: "unreadable" });
    } else {
      await finishUpload(id, { status: "empty" });
    }
    console.info(
      `Upload ${id}: ${items.length} item(s) read, ${missing.length} incomplete (${usage.model}, ${calls} call(s), ${usage.inputTokens} in / ${usage.outputTokens} out)`,
    );
  } catch (error) {
    const failure = signal.aborted ? "timeout" : failureOf(error);
    console.error(`Upload ${id} failed: ${failure} (${errorKind(error)})`);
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

/** Enough to find the cause, with nothing from the upload in it. */
export function errorKind(error: unknown): string {
  if (error instanceof Anthropic.APIError) {
    return `Claude API ${error.status ?? "connection error"}, request ${error.requestID ?? "unknown"}`;
  }
  const cause =
    error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
  const code = typeof cause?.code === "string" ? `, code ${cause.code}` : "";
  return `${error instanceof Error ? error.name : "unknown error"}${code}`;
}
