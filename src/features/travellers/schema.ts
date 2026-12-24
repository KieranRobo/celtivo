import { z } from "zod";

// The people going on a trip. There are no accounts: anyone with the trip link can pick any name,
// so who someone says they are labels what they add and must never unlock anything private.

export const MAX_TRAVELLERS = 50;
export const MAX_NAME_LENGTH = 40;

export const travellerNameSchema = z
  .string()
  .overwrite((name) => name.replace(/\s+/g, " ").trim())
  .min(1, "Enter a name")
  .max(MAX_NAME_LENGTH, `Keep names under ${MAX_NAME_LENGTH} characters`);

export const travellerInputSchema = z.object({ name: travellerNameSchema });

export type Traveller = {
  id: string;
  name: string;
  /** Their own address: whatever is forwarded to it is put down to them. */
  inboundAddress: string;
};

/** Names that differ only in case are the same name. Matches the index on `travellers`. */
export const nameKey = (name: string) => name.trim().toLowerCase();

/** "Sam, Aoife\nJack" → ["Sam", "Aoife", "Jack"], so a list can be pasted in one go. */
export function splitNames(text: string): string[] {
  return text
    .split(/[,;\n]/)
    .map((name) => name.trim())
    .filter(Boolean);
}

/** Why a change to the list was turned away. */
export type TravellerRefusal = "invalid" | "name-taken" | "full" | "not-found";
