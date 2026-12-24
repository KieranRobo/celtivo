import { IMAGE_LONG_EDGE, MAX_IMAGE_BYTES } from "./schema";

/** What the file picker offers. Leaving out HEIC makes iPhones hand over a JPEG instead. */
export const ACCEPTED_IMAGES = "image/jpeg,image/png,image/webp";

/**
 * Redraws an image at no more than 2,576 px along its long edge and saves it as a JPEG. Only the
 * pixels are copied, so the photo's location and other metadata never leave the device. Throws when
 * the browser can't open the file.
 */
export async function shrinkImage(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    // An <img> turns the photo the right way up before its metadata is lost.
    const image = new Image();
    image.src = url;
    await image.decode();

    const { width, height } = fitWithin(image.naturalWidth, image.naturalHeight, IMAGE_LONG_EDGE);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas");
    // JPEG has no transparency: without this, clear areas turn black.
    context.fillStyle = "white";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, width, height);

    for (const quality of [0.9, 0.75, 0.6]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (blob && blob.size <= MAX_IMAGE_BYTES) return blob;
    }
    throw new Error("Too large");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Scales a size down until its longer side is `longEdge`; a smaller one is left alone. */
export function fitWithin(width: number, height: number, longEdge: number) {
  if (width === 0 || height === 0) throw new Error("Empty image");
  const scale = Math.min(1, longEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
