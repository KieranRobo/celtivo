"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import * as api from "./api";
import { UploadRefused, type UploadDraft } from "./api";
import type { PendingUpload, UploadRefusal } from "./schema";
import { newUploadId } from "./secret";

/** An upload on this page: what the server says, or how sending it is going. */
export type PageUpload = {
  id: string;
  /** What was uploaded, while the page that sent it is still open. */
  draft?: UploadDraft;
  state:
    | { type: "working" }
    | { type: "refused"; reason: UploadRefusal | "connection" }
    | { type: "saved"; upload: PendingUpload };
};

type Sent = { id: string; draft: UploadDraft; refused?: UploadRefusal | "connection" };

const POLL_MS = 3_000;
/** How often to look for an upload whose answer never came, before calling it lost. */
const LOOKS = 3;

/** This browser's uploads to a trip. Images and text stay in memory here until they're dealt with. */
export function useUploads(
  slug: string,
  { onRead, onUnknownTraveller }: { onRead: () => void; onUnknownTraveller: (id: string) => void },
) {
  const queryClient = useQueryClient();
  const queryKey = ["uploads", slug];
  const { data: saved = [] } = useQuery({
    queryKey,
    queryFn: () => api.fetchUploads(slug),
    staleTime: 0,
    refetchInterval: ({ state }) =>
      state.data?.some((upload) => upload.status === "reading") ? POLL_MS : false,
  });
  const [sent, setSent] = useState<Sent[]>([]);

  const uploads: PageUpload[] = [
    ...sent
      .filter(({ id }) => !saved.some((upload) => upload.id === id))
      .map(({ id, draft, refused }) => ({
        id,
        draft,
        state: refused
          ? { type: "refused" as const, reason: refused }
          : { type: "working" as const },
      })),
    ...saved.map((upload) => ({
      id: upload.id,
      draft: sent.find(({ id }) => id === upload.id)?.draft,
      state:
        upload.status === "reading"
          ? { type: "working" as const }
          : { type: "saved" as const, upload },
    })),
  ];

  const setSaved = (change: (uploads: PendingUpload[]) => PendingUpload[]) =>
    queryClient.setQueryData<PendingUpload[]>(queryKey, (current) => change(current ?? []));

  /** Starts an upload and returns its id at once; `uploads` says how it goes. */
  function send(draft: UploadDraft, travellerId: string): string {
    const id = newUploadId();
    setSent((all) => [{ id, draft }, ...all]);
    void deliver(id, travellerId, draft);
    return id;
  }

  async function deliver(id: string, travellerId: string, draft: UploadDraft) {
    try {
      const found = await api.sendUpload(slug, id, travellerId, draft);
      await queryClient.cancelQueries({ queryKey });
      setSaved((all) => [...found, ...all.filter((upload) => upload.id !== id)]);
      onRead();
    } catch (error) {
      const refused =
        error instanceof UploadRefused
          ? error.reason
          : // The connection dropped, but the server may have the upload and be reading it.
            (await isOnServer(id))
            ? undefined
            : "connection";
      setSent((all) => all.map((one) => (one.id === id ? { ...one, refused } : one)));
      if (refused === "no-traveller") onUnknownTraveller(travellerId);
    }
  }

  async function isOnServer(id: string): Promise<boolean> {
    for (let look = 0; look < LOOKS; look++) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      const found = await api.fetchUploads(slug).catch(() => []);
      if (found.some((upload) => upload.id === id)) {
        setSaved(() => found);
        return true;
      }
    }
    return false;
  }

  /** Takes an upload off this page, with its images or text. */
  function forget(id: string) {
    setSent((all) => all.filter((one) => one.id !== id));
    setSaved((all) => all.filter((upload) => upload.id !== id));
  }

  /** Clears an upload's result on the server, then here. */
  async function discard({ id, state }: PageUpload) {
    if (state.type === "saved") {
      await api.discardUpload(slug, id);
      await queryClient.cancelQueries({ queryKey });
    }
    forget(id);
  }

  return { uploads, send, discard, forget };
}
