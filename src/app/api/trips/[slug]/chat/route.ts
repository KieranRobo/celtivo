import { parseBody } from "@/features/item-editing/http";
import { isChatOn, reply } from "@/features/trip-chat/http";
import { respond } from "@/features/trip-chat/respond";
import { chatRequestSchema } from "@/features/trip-chat/schema";
import { logged } from "@/lib/log";

/** Each one waits on Claude for a few seconds, so only this many at once. */
const MAX_AT_ONCE = 10;
let active = 0;

/** Answers a message about the trip, adds what it asks for, and suggests its edits and removals. */
export const POST = logged(
  "POST /api/trips/[slug]/chat",
  async (request: Request, { params }: RouteContext<"/api/trips/[slug]/chat">) => {
    if (!isChatOn()) return reply("not-found");
    if (!process.env.ANTHROPIC_API_KEY) return reply("not-configured");
    const body = await parseBody(request, chatRequestSchema);
    if (!body) return reply("invalid");
    if (active >= MAX_AT_ONCE) return reply("busy");
    active++;
    try {
      return reply(await respond((await params).slug, body));
    } finally {
      active--;
    }
  },
);
