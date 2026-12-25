import type { UploadDraft } from "./api";

type Kind = UploadDraft["type"];

const listeners = new Set<(kind: Kind) => void>();

/** Opens "Add something" on images or text, from anywhere on the trip page. */
export function requestAdd(kind: Kind): void {
  for (const listener of listeners) listener(kind);
}

export function onAddRequest(listener: (kind: Kind) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
