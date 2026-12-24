import { replyWith } from "@/features/travellers/http";
import { addTraveller } from "@/features/travellers/repository";
import { travellerInputSchema } from "@/features/travellers/schema";

/** Adds someone to the trip. Anyone with the link may, as there are no accounts yet. */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/trips/[slug]/travellers">,
) {
  const parsed = travellerInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return replyWith("invalid");
  return replyWith(await addTraveller((await params).slug, parsed.data.name), 201);
}
