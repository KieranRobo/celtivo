"use client";

import { ImagesIcon } from "@phosphor-icons/react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";

import type { UploadDraft } from "../api";
import { MAX_IMAGES, MAX_TEXT_CHARS, MAX_UPLOAD_BYTES } from "../schema";
import { ACCEPTED_IMAGES, shrinkImage } from "../shrink";
import { PickedImages } from "./preview-images";

const KINDS = [
  { value: "images", label: "Images" },
  { value: "text", label: "Text" },
] as const;

/** Room for the rest of the form beside the images. */
const FORM_BYTES = 64 * 1024;

/** Picks up to 10 images, or takes pasted text. */
export function ComposeForm({ onSend }: { onSend: (draft: UploadDraft) => void }) {
  const [kind, setKind] = useState<UploadDraft["type"]>("images");
  const [images, setImages] = useState<Blob[]>([]);
  const [text, setText] = useState("");
  const [isPreparing, setIsPreparing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  async function addFiles(files: File[]) {
    const room = MAX_IMAGES - images.length;
    const problems = files.length > room ? [`Only the first ${MAX_IMAGES} images were added.`] : [];
    setIsPreparing(true);
    const added: Blob[] = [];
    // One at a time: a phone can run out of memory opening ten photos at once.
    for (const file of files.slice(0, room)) {
      try {
        if (!ACCEPTED_IMAGES.split(",").includes(file.type)) throw new Error("Not an image");
        added.push(await shrinkImage(file));
      } catch {
        problems.push(`We can't open ${file.name}. Use a JPEG, PNG or WebP image.`);
      }
    }
    setImages((current) => [...current, ...added]);
    setProblem(problems.join(" ") || null);
    setIsPreparing(false);
  }

  const bytes = images.reduce((total, image) => total + image.size, 0);
  const isTooLarge = bytes > MAX_UPLOAD_BYTES - FORM_BYTES;
  const canSend =
    kind === "text" ? text.trim() !== "" : images.length > 0 && !isPreparing && !isTooLarge;

  return (
    <form
      className="flex flex-col gap-5 pb-[max(20px,env(safe-area-inset-bottom))]"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) onSend(kind === "text" ? { type: "text", text } : { type: "images", images });
      }}
    >
      <SegmentedControl
        aria-label="What to add"
        options={KINDS}
        value={kind}
        onValueChange={setKind}
      />

      {kind === "images" ? (
        <div className="flex flex-col gap-4">
          <p className="m-0 text-[14px] text-neutral-700">
            Screenshots of a booking or a chat, or a photo of a ticket. Put images of the same
            booking together, up to {MAX_IMAGES}.
          </p>
          {images.length > 0 && (
            <PickedImages
              images={images}
              onRemove={(removed) => {
                setImages(images.filter((_, index) => index !== removed));
                setProblem(null);
              }}
            />
          )}
          <input
            ref={picker}
            type="file"
            multiple
            accept={ACCEPTED_IMAGES}
            aria-label="Choose images"
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              // So that picking the same file again counts as a change.
              event.target.value = "";
              if (files.length > 0) void addFiles(files);
            }}
          />
          {images.length < MAX_IMAGES && (
            <Button
              variant="secondary"
              size="lg"
              className="self-start"
              disabled={isPreparing}
              onClick={() => picker.current?.click()}
            >
              <ImagesIcon size={18} />
              {isPreparing ? "Preparing…" : images.length > 0 ? "Add more" : "Choose images"}
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <label htmlFor="upload-text" className="text-[14px] text-neutral-700">
            Paste a message, a confirmation or anything else with a plan in it.
          </label>
          <Textarea
            id="upload-text"
            rows={8}
            maxLength={MAX_TEXT_CHARS}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Table booked at Casa Falsa, Sunday 8.30pm, 6 of us"
          />
        </div>
      )}

      <p role="alert" className="m-0 text-[13px] text-danger-600 empty:hidden">
        {kind === "images" &&
          (isTooLarge ? "Those are too large together. Take one out." : problem)}
      </p>

      <div className="flex flex-col gap-3 border-t border-neutral-300 pt-5">
        <Button type="submit" size="lg" className="sm:self-start" disabled={!canSend}>
          Read it
        </Button>
        <p className="m-0 text-[12.5px] text-neutral-600">
          You check the details before the group sees anything. Claude, Anthropic&apos;s AI, reads
          the {kind === "text" ? "text" : "images"}, and we don&apos;t keep a copy.
        </p>
      </div>
    </form>
  );
}
