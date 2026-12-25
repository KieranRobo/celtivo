import { z } from "zod";

import { insertTrip } from "@/features/trips/repository";
import { createTripSchema } from "@/features/trips/schema";
import { logged, tagLog } from "@/lib/log";

export const POST = logged("POST /api/trips", async (request: Request) => {
  const parsed = createTripSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const errors = z.flattenError(parsed.error).fieldErrors;
    tagLog({ refused: "invalid", fields: Object.keys(errors) });
    return Response.json({ errors }, { status: 400 });
  }

  const trip = await insertTrip(parsed.data);
  return Response.json(trip, { status: 201 });
});
