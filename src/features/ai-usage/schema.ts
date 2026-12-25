/**
 * What a Claude call was for. Nothing makes "compose_page" calls now, but trips that had an AI page plan
 * still count what it cost.
 */
export const aiCallPurposeValues = ["read_email", "read_upload", "compose_page", "chat"] as const;
export type AiCallPurpose = (typeof aiCallPurposeValues)[number];

/** What a trip has spent on Claude so far. */
export type AiSpend = {
  /** US dollars, across every call with a known price. */
  dollars: number;
  emailsRead: number;
  uploadsRead: number;
  /** A message can take two calls. */
  chatCalls: number;
  /** Models we have no price for: their calls are missing from `dollars`. */
  unpricedModels: string[];
};
