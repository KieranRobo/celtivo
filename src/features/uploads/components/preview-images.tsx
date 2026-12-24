"use client";

import { XIcon } from "@phosphor-icons/react";
import { useCallback, useState } from "react";

import { cn } from "@/lib/utils";

/** An image held in memory. */
function BlobImage({ blob, alt, className }: { blob: Blob; alt: string; className?: string }) {
  const show = useCallback(
    (image: HTMLImageElement) => {
      const url = URL.createObjectURL(blob);
      image.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [blob],
  );
  // eslint-disable-next-line @next/next/no-img-element -- next/image can't show a local blob
  return <img ref={show} alt={alt} className={className} />;
}

/** The images picked so far, each with a button to take it out. */
export function PickedImages({
  images,
  onRemove,
}: {
  images: Blob[];
  onRemove: (index: number) => void;
}) {
  return (
    <ul className="m-0 grid list-none grid-cols-3 gap-2.5 p-0 sm:grid-cols-5">
      {images.map((image, index) => (
        <li key={index} className="relative">
          <BlobImage
            blob={image}
            alt={`Image ${index + 1}`}
            className="aspect-[3/4] w-full rounded-md border border-neutral-300 object-cover"
          />
          <button
            type="button"
            aria-label={`Remove image ${index + 1}`}
            onClick={() => onRemove(index)}
            className="absolute top-0 right-0 grid size-11 cursor-pointer place-items-center"
          >
            <span className="grid size-6 place-items-center rounded-full bg-neutral-900 text-neutral-100">
              <XIcon size={13} weight="bold" />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The originals beside what was read from them. Tapping one shows it at full size. */
export function OriginalImages({ images }: { images: Blob[] }) {
  const [enlarged, setEnlarged] = useState<number | null>(null);
  return (
    <ul className="m-0 flex list-none gap-2.5 overflow-x-auto p-0 lg:flex-col lg:overflow-visible">
      {images.map((image, index) => {
        const isLarge = enlarged === index;
        return (
          <li key={index} className={cn("shrink-0", isLarge && "w-full")}>
            <button
              type="button"
              aria-pressed={isLarge}
              aria-label={`Image ${index + 1}: ${isLarge ? "show smaller" : "show larger"}`}
              onClick={() => setEnlarged(isLarge ? null : index)}
              className={cn(
                "block overflow-auto rounded-md border border-neutral-300 bg-neutral-200 p-0 lg:w-full",
                isLarge ? "w-full cursor-zoom-out" : "cursor-zoom-in",
              )}
            >
              <BlobImage
                blob={image}
                alt={`Image ${index + 1}`}
                className={cn(
                  "block",
                  isLarge
                    ? "w-full"
                    : "h-44 w-auto lg:h-auto lg:max-h-[60vh] lg:w-full lg:object-contain",
                )}
              />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
