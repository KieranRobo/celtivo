import { getTripStatus } from "@/features/trip-live/repository";
import { logged } from "@/lib/log";

/** Whether the trip's page has changed, and whether more is coming. Open pages poll this. */
export const GET = logged(
  "GET /api/trips/[slug]/status",
  async (_: Request, { params }: RouteContext<"/api/trips/[slug]/status">) => {
    const status = await getTripStatus((await params).slug);
    return Response.json(status ?? { error: "not-found" }, {
      status: status ? 200 : 404,
      headers: { "Cache-Control": "no-store" },
    });
  },
  { quiet: true },
);
