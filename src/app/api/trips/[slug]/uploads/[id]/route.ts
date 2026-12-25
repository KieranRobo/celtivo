import { asUploader, refuse } from "@/features/uploads/http";
import { isUuid } from "@/features/uploads/input";
import { discardUpload } from "@/features/uploads/repository";
import { logged, tagLog } from "@/lib/log";

/** Discards an upload: its result is cleared at once. */
export const DELETE = logged(
  "DELETE /api/trips/[slug]/uploads/[id]",
  async (request: Request, { params }: RouteContext<"/api/trips/[slug]/uploads/[id]">) => {
    const { slug, id } = await params;
    return asUploader(request, slug, async (uploader) => {
      if (!isUuid(id)) return refuse("not-found");
      tagLog({ upload: id });
      await discardUpload(uploader, id);
      return new Response(null, { status: 204 });
    });
  },
);
