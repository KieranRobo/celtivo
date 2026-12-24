import { z } from "zod";

import { replyWith } from "@/features/travellers/http";
import { removeTraveller, renameTraveller } from "@/features/travellers/repository";
import { travellerInputSchema } from "@/features/travellers/schema";

type Context = RouteContext<"/api/trips/[slug]/travellers/[id]">;

const isId = (id: string) => z.guid().safeParse(id).success;

export async function PATCH(request: Request, { params }: Context) {
  const { slug, id } = await params;
  if (!isId(id)) return replyWith("not-found");
  const parsed = travellerInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return replyWith("invalid");
  return replyWith(await renameTraveller(slug, id, parsed.data.name));
}

export async function DELETE(_request: Request, { params }: Context) {
  const { slug, id } = await params;
  const result = isId(id) ? await removeTraveller(slug, id) : "not-found";
  return result === "removed" ? new Response(null, { status: 204 }) : replyWith(result);
}
