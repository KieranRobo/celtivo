import { createHash, timingSafeEqual } from "node:crypto";

import { tokenFromAddress } from "@/features/inbound/address";
import { parseHeaders } from "@/features/inbound/headers";
import { storeInboundEmail } from "@/features/inbound/repository";
import { inboundNoticeSchema } from "@/features/inbound/schema";
import { logged, tagLog } from "@/lib/log";

/**
 * Called by the Email Worker after it has saved a raw message to R2. Answers 404 for an
 * address that isn't a trip's, so the Worker can bounce it; any other non-2xx makes the
 * Worker retry later.
 */
export const POST = logged("POST /api/inbound/email", async (request: Request) => {
  const secret = process.env.INBOUND_EMAIL_SECRET;
  if (!secret) {
    return refuse("not-configured", 503);
  }
  if (!isAuthorized(request.headers.get("authorization"), secret)) {
    return refuse("unauthorized", 401);
  }

  const parsed = inboundNoticeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return refuse("invalid-notice", 400);
  const notice = parsed.data;
  tagLog({ key: notice.key });

  const token = tokenFromAddress(notice.to);
  if (!token) return refuse("unknown-address", 404);

  const outcome = await storeInboundEmail(token, notice, await parseHeaders(notice.headers));
  if (outcome === "unknown-trip") return refuse("unknown-address", 404);
  tagLog({ outcome });
  return Response.json({ status: outcome });
});

function refuse(error: string, status: number) {
  tagLog({ refused: error });
  return Response.json({ error }, { status });
}

function isAuthorized(header: string | null, secret: string): boolean {
  // Hash both sides so timingSafeEqual gets equal-length input whatever was sent.
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header ?? ""), digest(`Bearer ${secret}`));
}
