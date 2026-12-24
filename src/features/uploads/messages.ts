import type { PageUpload } from "./use-uploads";
import {
  MAX_IMAGES,
  UPLOADS_PER_DAY,
  type UploadFailure,
  type UploadKind,
  type UploadRefusal,
} from "./schema";

type Message = { title: string; body: string; canRetry: boolean };

const FAILURES: Record<UploadFailure, Message> = {
  unreadable: {
    title: "We couldn't read that",
    body: "It may be blurry, cropped or damaged. Try a clearer picture, or paste the text instead.",
    canRetry: false,
  },
  timeout: {
    title: "That took too long",
    body: "Reading it didn't finish in time. Try again, or split it into smaller uploads.",
    canRetry: true,
  },
  interrupted: {
    title: "Reading was interrupted",
    body: "Something on our side cut it short, and nothing was added. Please try again.",
    canRetry: true,
  },
  failed: {
    title: "Something went wrong",
    body: "We couldn't read it this time, and nothing was added. Please try again.",
    canRetry: true,
  },
};

const REFUSALS: Record<UploadRefusal | "connection", Message> = {
  connection: {
    title: "The upload didn't get through",
    body: "Check your connection and try again. Nothing was added.",
    canRetry: true,
  },
  "upload-limit": {
    title: "That's enough for today",
    body: `A trip can take ${UPLOADS_PER_DAY} uploads in 24 hours, and this one has. Try again later.`,
    canRetry: true,
  },
  "ai-limit": {
    title: "That's enough for today",
    body: "This trip has reached its daily limit for reading bookings. Try again later.",
    canRetry: true,
  },
  busy: {
    title: "We're busy right now",
    body: "A lot of uploads arrived at once. Try again in a minute.",
    canRetry: true,
  },
  "not-configured": {
    title: "Uploads aren't available",
    body: "Reading uploads is switched off at the moment. Try again later.",
    canRetry: true,
  },
  "server-error": FAILURES.failed,
  "too-many": {
    title: "Too many images",
    body: `Add up to ${MAX_IMAGES} images at a time.`,
    canRetry: false,
  },
  "too-large": {
    title: "That's too large",
    body: "Add fewer images at a time, or less text.",
    canRetry: false,
  },
  "bad-type": {
    title: "We can't open that file",
    body: "Use JPEG, PNG or WebP images.",
    canRetry: false,
  },
  "no-traveller": {
    title: "Say who you are first",
    body: "The name you picked isn't on the trip any more. Pick one from the list, then try again.",
    canRetry: true,
  },
  invalid: {
    title: "Something was wrong with that upload",
    body: "Add it again from the start.",
    canRetry: false,
  },
  "not-found": {
    title: "We couldn't find this trip",
    body: "Reload the page and try again.",
    canRetry: false,
  },
};

const EMPTY: Record<UploadKind, string> = {
  images: "We didn't see a confirmed plan in it. If there is one, try a picture that shows it all.",
  text: "We didn't see a confirmed plan in it. If there is one, include its date and place.",
};

/** What to tell the uploader when there's nothing to review; null when there is, or not yet. */
export function messageFor({ state }: PageUpload): Message | null {
  if (state.type === "working") return null;
  if (state.type === "refused") return REFUSALS[state.reason];
  const { status, failure, kind } = state.upload;
  if (status === "empty") return { title: "Nothing found", body: EMPTY[kind], canRetry: false };
  return status === "failed" ? FAILURES[failure ?? "failed"] : null;
}
