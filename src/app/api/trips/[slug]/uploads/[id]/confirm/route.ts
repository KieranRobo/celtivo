import { z } from "zod";

import { reviewItemSchema } from "@/features/extraction/items/schema";
import { asUploader, refuse, reply } from "@/features/uploads/http";
import { isUuid, readUpTo } from "@/features/uploads/input";
import { confirmUpload } from "@/features/uploads/repository";
import { whoIsOnSchema } from "@/features/whos-on/schema";
import { logged, tagLog } from "@/lib/log";

const MAX_BYTES = 256 * 1024;

const confirmSchema = z.object({
  entries: z
    .array(
      z.object({
        item: reviewItemSchema,
        notSameAs: z.array(z.string()),
        // Left out when they didn't say.
        who: whoIsOnSchema.nullish(),
      }),
    )
    .min(1)
    .max(50),
});

const STATUS = { confirmed: 200, gone: 404, "check-fields": 422, duplicates: 409 };

/** Adds the items the uploader has checked to the trip. */
export const POST = logged(
  "POST /api/trips/[slug]/uploads/[id]/confirm",
  async (request: Request, { params }: RouteContext<"/api/trips/[slug]/uploads/[id]/confirm">) => {
    const { slug, id } = await params;
    return asUploader(request, slug, async (uploader) => {
      if (!isUuid(id)) return refuse("not-found");
      tagLog({ upload: id });
      const body = await readUpTo(request, MAX_BYTES);
      if (!body) return refuse("too-large");
      const parsed = confirmSchema.safeParse(parseJson(new TextDecoder().decode(body)));
      if (!parsed.success) return refuse("invalid");
      const result = await confirmUpload(uploader, id, parsed.data.entries);
      tagLog({
        outcome: result.outcome,
        // A problem can quote the value it's about, after the colon.
        problems:
          result.outcome === "check-fields"
            ? result.problems.flatMap(({ messages }) => messages.map((text) => text.split(":")[0]))
            : null,
        duplicate_of:
          result.outcome === "duplicates" ? result.matches.flat().map((match) => match.id) : null,
      });
      return reply(result, STATUS[result.outcome]);
    });
  },
);

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
