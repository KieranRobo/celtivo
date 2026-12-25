import { parseBody } from "@/features/item-editing/http";
import { replyWith } from "@/features/whos-on/http";
import { setWho } from "@/features/whos-on/repository";
import { whoRequestSchema } from "@/features/whos-on/schema";
import { logged } from "@/lib/log";

/** Says who a plan is for. Anyone on the trip may. */
export const POST = logged(
  "POST /api/trips/[slug]/who",
  async (request: Request, { params }: RouteContext<"/api/trips/[slug]/who">) => {
    const body = await parseBody(request, whoRequestSchema);
    if (!body) return replyWith({ outcome: "invalid" });
    const { travellerId, ...change } = body;
    return replyWith(await setWho((await params).slug, travellerId, change));
  },
);
