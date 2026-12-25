import { parseBody, replyWith } from "@/features/item-editing/http";
import { deleteItem, getEditView, saveEdit } from "@/features/item-editing/repository";
import { editRequestSchema, travellerRequestSchema } from "@/features/item-editing/schema";
import { logged } from "@/lib/log";

type Context = RouteContext<"/api/trips/[slug]/items/[id]">;

/** An item as its edit form shows it. Its private values are left out, only that it has them. */
export const GET = logged(
  "GET /api/trips/[slug]/items/[id]",
  async (_: Request, { params }: Context) => {
    const view = await getEditView(await params);
    return view
      ? Response.json(view, { headers: { "Cache-Control": "no-store" } })
      : replyWith({ outcome: "not-found" });
  },
  { quiet: true },
);

/** Saves an edit. Anyone on the trip may change any item. */
export const PATCH = logged(
  "PATCH /api/trips/[slug]/items/[id]",
  async (request: Request, { params }: Context) => {
    const body = await parseBody(request, editRequestSchema);
    if (!body) return replyWith({ outcome: "invalid" });
    const { travellerId, ...edit } = body;
    const result = await saveEdit(await params, travellerId, edit);
    // Deleting it is a success, but finding it deleted isn't.
    return result.outcome === "deleted" ? replyWith(result, 410) : replyWith(result);
  },
);

/** Takes an item off the trip. It can be put back: see restore/. */
export const DELETE = logged(
  "DELETE /api/trips/[slug]/items/[id]",
  async (request: Request, { params }: Context) => {
    const body = await parseBody(request, travellerRequestSchema);
    if (!body) return replyWith({ outcome: "invalid" });
    return replyWith(await deleteItem(await params, body.travellerId));
  },
);
