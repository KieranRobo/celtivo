import { parseBody, replyWith } from "@/features/item-editing/http";
import { acceptItem } from "@/features/item-editing/repository";
import { acceptRequestSchema } from "@/features/item-editing/schema";
import { logged } from "@/lib/log";

/** "Looks right": clears what an item's "Check this" says, for everyone on the trip. */
export const POST = logged(
  "POST /api/trips/[slug]/items/[id]/accept",
  async (request: Request, { params }: RouteContext<"/api/trips/[slug]/items/[id]/accept">) => {
    const body = await parseBody(request, acceptRequestSchema);
    if (!body) return replyWith({ outcome: "invalid" });
    const { travellerId, ...acceptance } = body;
    const result = await acceptItem(await params, travellerId, acceptance);
    return result.outcome === "deleted" ? replyWith(result, 410) : replyWith(result);
  },
);
