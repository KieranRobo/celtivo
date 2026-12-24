/** What a Claude call was for. The page step (phase 3a) will add its own. */
export const aiCallPurposeValues = ["read_email", "read_upload"] as const;
export type AiCallPurpose = (typeof aiCallPurposeValues)[number];

/** What a trip has spent on Claude so far. */
export type AiSpend = {
  /** US dollars, across every call with a known price. */
  dollars: number;
  emailsRead: number;
  uploadsRead: number;
  /** Models we have no price for: their calls are missing from `dollars`. */
  unpricedModels: string[];
};
