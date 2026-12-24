import { z } from "zod";

import { MAX_TRAVELLERS, nameKey, travellerNameSchema } from "../travellers/schema";

/** Shared by the create-trip form (client) and the /api/trips handler (server). */
export const createTripSchema = z
  .object({
    name: z.string().trim().min(1, "Give the trip a name").max(80, "Keep it under 80 characters"),
    destination: z.string().trim().max(120).optional(),
    roughDates: z.string().trim().max(80).optional(),
    /** The organiser's own name. */
    you: travellerNameSchema,
    /** Everyone else, as far as they know now. */
    others: z
      .array(travellerNameSchema)
      .max(MAX_TRAVELLERS - 1, `A trip can have up to ${MAX_TRAVELLERS} people`),
  })
  .superRefine(({ you, others }, context) => {
    const names = [you, ...others];
    const repeated = names.find(
      (name, index) => names.findIndex((other) => nameKey(other) === nameKey(name)) !== index,
    );
    if (!repeated) return;
    context.addIssue({
      code: "custom",
      path: ["others"],
      message: `${repeated} is there twice. Add an initial to tell them apart.`,
    });
  });

export type CreateTripInput = z.infer<typeof createTripSchema>;

export type Trip = Omit<CreateTripInput, "you" | "others"> & {
  id: string;
  slug: string;
  /** ISO timestamp — a string so the type holds on both sides of the JSON API. */
  createdAt: string;
  /** The trip dashboard: https://celtivo.com/trip/<slug>. */
  url: string;
  inviteUrl: string;
};

/** A trip just created, and which of its travellers created it. */
export type CreatedTrip = Trip & { yourId: string };
