import { asUploader, refuse } from "@/features/uploads/http";
import { isUploadId } from "@/features/uploads/input";
import { discardUpload } from "@/features/uploads/repository";

/** Discards an upload: its result is cleared at once. */
export async function DELETE(
  request: Request,
  { params }: RouteContext<"/api/trips/[slug]/uploads/[id]">,
) {
  const { slug, id } = await params;
  return asUploader(request, slug, async (uploader) => {
    if (!isUploadId(id)) return refuse("not-found");
    await discardUpload(uploader, id);
    return new Response(null, { status: 204 });
  });
}
