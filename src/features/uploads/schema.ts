import type { ReviewItem, TripItem } from "@/features/extraction/items/schema";
import type { TripItemMatch } from "@/features/trip-items/schema";

// Uploads of screenshots and pasted text, shared by the database, the API and the browser. The
// design is in docs/product/trip-page.md. Only type imports: drizzle-kit loads this file.

export const MAX_IMAGES = 10;
/** The most pixels Haiku uses along an image's long edge. */
export const IMAGE_LONG_EDGE = 2_576;
/** A shrunk photo is 1 to 2 MB. Claude refuses images over 10 MB once base64-encoded. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_TEXT_CHARS = 20_000;
export const UPLOADS_PER_DAY = 20;
export const KEEP_RESULT_DAYS = 7;

export const uploadKindValues = ["images", "text"] as const;
export type UploadKind = (typeof uploadKindValues)[number];

/**
 * - reading: Claude is reading it now, during the upload request
 * - ready: waiting for the uploader to confirm; the only status with a result
 * - empty: read, but there was no plan in it
 * - failed: `failure` says why
 * - confirmed, discarded, expired: closed, and its result cleared
 */
export const uploadStatusValues = [
  "reading",
  "ready",
  "empty",
  "failed",
  "confirmed",
  "discarded",
  "expired",
] as const;
export type UploadStatus = (typeof uploadStatusValues)[number];

/** "interrupted" is a read that never finished, because the server restarted. */
export const uploadFailureValues = ["unreadable", "timeout", "interrupted", "failed"] as const;
export type UploadFailure = (typeof uploadFailureValues)[number];

/** What Claude read, after our checks. Holds references and door codes: only for the uploader. */
export type UploadResult = {
  items: TripItem[];
  /** What Claude inferred or could barely read. */
  uncertain: string[];
  /** Plans Claude saw but couldn't fill in. */
  missing: string[];
};

/** An upload as the browser that made it sees it. */
export type PendingUpload = {
  id: string;
  kind: UploadKind;
  status: "reading" | "ready" | "empty" | "failed";
  failure: UploadFailure | null;
  entries: ReviewEntry[];
  uncertain: string[];
  missing: string[];
};

export type ReviewEntry = {
  item: ReviewItem;
  /** What our checks found wrong with it. */
  issues: string[];
  /** Items already on the trip that it may repeat. */
  matches: TripItemMatch[];
};

/** Why an upload was turned away before anything was read or stored. */
export type UploadRefusal =
  | "not-found"
  /** The uploader hasn't said who they are, or has been taken off the trip. */
  | "no-traveller"
  | "invalid"
  | "bad-type"
  | "too-many"
  | "too-large"
  | "upload-limit"
  | "ai-limit"
  | "busy"
  | "not-configured"
  | "server-error";

/** Something to put right before an entry can be added; `index` is its place in the request. */
export type EntryProblem = { index: number; messages: string[] };

export type ConfirmOutcome =
  | { outcome: "confirmed" }
  /** Cleared, discarded or never this browser's. */
  | { outcome: "gone" }
  | { outcome: "check-fields"; problems: EntryProblem[] }
  /** Matches the uploader hasn't been asked about; one list for each entry sent. */
  | { outcome: "duplicates"; matches: TripItemMatch[][] };
