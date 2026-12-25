import { parseBody } from "@/features/item-editing/http";
import { replyWith } from "@/features/whos-on/http";
import { undoWho } from "@/features/whos-on/repository";
import { undoRequestSchema } from "@/features/whos-on/schema";
import { logged } from "@/lib/log";

/** Puts back who a plan was for, from what the change before it answered. */
export const POST = logged(
  "POST /api/trips/[slug]/who/undo",
  async (request: Request, { params }: RouteContext<"/api/trips/[slug]/who/undo">) => {
    const body = await parseBody(request, undoRequestSchema);
    if (!body) return replyWith({ outcome: "invalid" });
    const { travellerId, ...undo } = body;
    return replyWith(await undoWho((await params).slug, travellerId, undo));
  },
);
