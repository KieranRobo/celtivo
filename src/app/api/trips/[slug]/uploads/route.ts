import { asUploader, refuse, reply } from "@/features/uploads/http";
import { drain, parseUpload } from "@/features/uploads/input";
import { readUpload } from "@/features/uploads/read";
import { listPendingUploads, uploadLimitReached } from "@/features/uploads/repository";

/** Uploads are held in memory while they're read, so only this many at once. */
const MAX_AT_ONCE = 10;
let active = 0;

type Context = RouteContext<"/api/trips/[slug]/uploads">;

/** This browser's uploads that are being read or waiting to be confirmed. */
export async function GET(request: Request, { params }: Context) {
  return asUploader(request, (await params).slug, async (uploader) =>
    reply({ uploads: await listPendingUploads(uploader) }),
  );
}

/** Reads screenshots or pasted text, and answers when the result is ready to check. */
export async function POST(request: Request, { params }: Context) {
  return asUploader(request, (await params).slug, async (uploader, trip) => {
    const refused = !process.env.ANTHROPIC_API_KEY
      ? "not-configured"
      : active >= MAX_AT_ONCE
        ? "busy"
        : await uploadLimitReached(uploader.tripId);
    if (refused) {
      await drain(request);
      return refuse(refused);
    }

    active++;
    try {
      const input = await parseUpload(request);
      if (typeof input === "string") return refuse(input);
      const refusal = await readUpload(uploader, trip, input);
      if (refusal) return refuse(refusal);
      const uploads = await listPendingUploads(uploader);
      return reply({ uploads: uploads.filter((upload) => upload.id === input.id) });
    } finally {
      active--;
    }
  });
}
