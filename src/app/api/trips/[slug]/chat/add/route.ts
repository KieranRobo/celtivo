import { parseBody } from "@/features/item-editing/http";
import { isChatOn, reply } from "@/features/trip-chat/http";
import { addAnyway } from "@/features/trip-chat/respond";
import { addRequestSchema } from "@/features/trip-chat/schema";
import { logged } from "@/lib/log";

/** Adds an item that the chat held back because the trip may have it already. Makes no Claude call. */
export const POST = logged(
  "POST /api/trips/[slug]/chat/add",
  async (request: Request, { params }: RouteContext<"/api/trips/[slug]/chat/add">) => {
    if (!isChatOn()) return reply("not-found");
    const body = await parseBody(request, addRequestSchema);
    return reply(body ? await addAnyway((await params).slug, body) : "invalid");
  },
);
