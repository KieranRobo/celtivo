import type { ExtractionSource, ImageMediaType } from "@/features/extraction/items/prompt";
import { normalizeLocalTime } from "@/features/extraction/time";

import {
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
  MAX_TEXT_CHARS,
  MAX_UPLOAD_BYTES,
  type UploadRefusal,
} from "./schema";

export type UploadSource = Exclude<ExtractionSource, { type: "email" }>;
export type UploadInput = { id: string; travellerId: string; source: UploadSource };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

/**
 * Reads an upload's form into memory and checks it. Nothing the browser claims is trusted: sizes are
 * counted here and an image's type comes from its bytes. Next sets no size limit on route handlers
 * and `formData()` keeps files in memory, so this limit is the only one and nothing reaches the disk.
 */
export async function parseUpload(
  request: Request,
  now = new Date(),
): Promise<UploadInput | UploadRefusal> {
  const body = await readUpTo(request, MAX_UPLOAD_BYTES);
  if (!body) return "too-large";

  let form: FormData;
  try {
    const headers = { "content-type": request.headers.get("content-type") ?? "" };
    form = await new Response(body, { headers }).formData();
  } catch {
    return "invalid";
  }

  const id = form.get("id");
  const files = form.getAll("images");
  const text = form.get("text");
  if (!isUuid(id)) return "invalid";
  const travellerId = form.get("travellerId");
  if (!isUuid(travellerId)) return "no-traveller";
  const uploadedAt = uploadTime(form.get("uploadedAt"), now);

  if (text !== null) {
    if (typeof text !== "string" || files.length > 0 || !text.trim()) return "invalid";
    if (text.length > MAX_TEXT_CHARS) return "too-large";
    return { id, travellerId, source: { type: "text", text: text.trim(), uploadedAt } };
  }

  if (files.length === 0) return "invalid";
  if (files.length > MAX_IMAGES) return "too-many";
  const images = [];
  for (const file of files) {
    if (typeof file === "string") return "invalid";
    if (file.size > MAX_IMAGE_BYTES) return "too-large";
    const data = new Uint8Array(await file.arrayBuffer());
    const mediaType = imageType(data);
    if (!mediaType) return "bad-type";
    images.push({ mediaType, data });
  }
  return { id, travellerId, source: { type: "images", images, uploadedAt } };
}

/** An image's type from its first bytes, or null when it isn't one we accept. */
export function imageType(data: Uint8Array): ImageMediaType | null {
  const head = Buffer.from(data.subarray(0, 12)).toString("latin1");
  if (head.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (head.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (head.startsWith("RIFF") && head.endsWith("WEBP")) return "image/webp";
  return null;
}

/**
 * The time on the uploader's clock, which settles words like "tomorrow". Clocks differ from UTC by
 * 14 hours at most; anything further out is wrong, and UTC is used instead.
 */
export function uploadTime(claimed: unknown, now: Date): string {
  const local = typeof claimed === "string" ? normalizeLocalTime(claimed) : null;
  const hoursOut = local ? Math.abs(Date.parse(`${local}Z`) - now.getTime()) / 3_600_000 : Infinity;
  return local && hoursOut < 15 ? local : now.toISOString().slice(0, 16);
}

/** The body as bytes, or null as soon as it passes `limit`, whatever Content-Length said. */
export async function readUpTo(
  request: Request,
  limit: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length")) > limit) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop early cancels the stream.
  for await (const chunk of chunksOf(request)) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}

const chunksOf = (request: Request) =>
  (request.body ?? []) as AsyncIterable<Uint8Array> | Iterable<Uint8Array>;

/**
 * Reads and drops what's left of a body we're refusing. Answering while the browser is still sending
 * can make it report a broken connection instead of our answer.
 */
export async function drain(request: Request) {
  let size = 0;
  try {
    for await (const chunk of chunksOf(request)) {
      size += chunk.length;
      if (size > MAX_UPLOAD_BYTES) return;
    }
  } catch {
    // The browser hung up, which is fine here.
  }
}
