import { asUploader, refuse, reply } from "@/features/uploads/http";
import { drain, parseUpload } from "@/features/uploads/input";
import { readUpload } from "@/features/uploads/read";
import { listPendingUploads, uploadLimitReached } from "@/features/uploads/repository";
import { logged, tagLog } from "@/lib/log";

/** Uploads are held in memory while they're read, so only this many at once. */
const MAX_AT_ONCE = 10;
let active = 0;

type Context = RouteContext<"/api/trips/[slug]/uploads">;

/** This browser's uploads that are being read or waiting to be confirmed. */
export const GET = logged(
  "GET /api/trips/[slug]/uploads",
  async (request: Request, { params }: Context) =>
    asUploader(request, (await params).slug, async (uploader) =>
      reply({ uploads: await listPendingUploads(uploader) }),
    ),
  { quiet: true },
);

/** Reads screenshots or pasted text, and answers when the result is ready to check. */
export const POST = logged(
  "POST /api/trips/[slug]/uploads",
  async (request: Request, { params }: Context) => {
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
        tagLog({ upload: input.id });
        const refusal = await readUpload(uploader, trip, input);
        if (refusal) return refuse(refusal);
        const uploads = (await listPendingUploads(uploader)).filter(({ id }) => id === input.id);
        const entries = uploads.flatMap((upload) => upload.entries);
        tagLog({
          result: uploads.at(0)?.status,
          possible_duplicates: entries.filter((entry) => entry.matches.length > 0).length,
        });
        return reply({ uploads });
      } finally {
        active--;
      }
    });
  },
);
