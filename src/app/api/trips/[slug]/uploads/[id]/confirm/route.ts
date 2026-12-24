import { z } from "zod";

import { reviewItemSchema } from "@/features/extraction/items/schema";
import { asUploader, refuse, reply } from "@/features/uploads/http";
import { isUploadId, readUpTo } from "@/features/uploads/input";
import { confirmUpload } from "@/features/uploads/repository";

const MAX_BYTES = 256 * 1024;

const confirmSchema = z.object({
  entries: z
    .array(z.object({ item: reviewItemSchema, notSameAs: z.array(z.string()) }))
    .min(1)
    .max(50),
});

const STATUS = { confirmed: 200, gone: 404, "check-fields": 422, duplicates: 409 };

/** Adds the items the uploader has checked to the trip. */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/trips/[slug]/uploads/[id]/confirm">,
) {
  const { slug, id } = await params;
  return asUploader(request, slug, async (uploader) => {
    if (!isUploadId(id)) return refuse("not-found");
    const body = await readUpTo(request, MAX_BYTES);
    if (!body) return refuse("too-large");
    const parsed = confirmSchema.safeParse(parseJson(new TextDecoder().decode(body)));
    if (!parsed.success) return refuse("invalid");
    const result = await confirmUpload(uploader, id, parsed.data.entries);
    return reply(result, STATUS[result.outcome]);
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
