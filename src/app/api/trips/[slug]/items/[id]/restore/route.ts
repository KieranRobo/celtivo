import { parseBody, replyWith } from "@/features/item-editing/http";
import { restoreItem } from "@/features/item-editing/repository";
import { travellerRequestSchema } from "@/features/item-editing/schema";
import { logged } from "@/lib/log";

/** Puts a deleted item back on the trip. */
export const POST = logged(
  "POST /api/trips/[slug]/items/[id]/restore",
  async (request: Request, { params }: RouteContext<"/api/trips/[slug]/items/[id]/restore">) => {
    const body = await parseBody(request, travellerRequestSchema);
    if (!body) return replyWith({ outcome: "invalid" });
    return replyWith(await restoreItem(await params, body.travellerId));
  },
);
