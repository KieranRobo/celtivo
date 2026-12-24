// @vitest-environment node
import { describe, expect, it } from "vitest";

import { parseUpload, readUpTo, uploadTime } from "./input";
import { MAX_IMAGE_BYTES, MAX_IMAGES, MAX_TEXT_CHARS, MAX_UPLOAD_BYTES } from "./schema";

const ID = "3f0c1f6e-5a55-4d53-9a53-0a3f7a2f9b10";
const TRAVELLER = "8a1d7c52-0b6e-4f0e-9c3b-5d2e6f7a8b90";
const NOW = new Date("2027-05-02T21:00:00Z");
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1];
const PNG = [0x89, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13];
const WEBP = [...Buffer.from("RIFF\0\0\0\0WEBPVP8 ")];

const file = (bytes: number[], type = "image/jpeg", size = bytes.length) => {
  const data = new Uint8Array(size);
  data.set(bytes);
  return new File([data], "photo.jpg", { type });
};
const parse = (fields: Record<string, string | File[]>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries({ id: ID, travellerId: TRAVELLER, ...fields })) {
    for (const one of typeof value === "string" ? [value] : value) form.append(name, one);
  }
  return parseUpload(new Request("http://x/", { method: "POST", body: form }), NOW);
};

describe("parseUpload", () => {
  it("takes an image's type from its bytes, not the name or type claimed", async () => {
    const images = [file(PNG), file(JPEG, "text/html"), file(WEBP)];
    expect(await parse({ images })).toMatchObject({
      id: ID,
      source: {
        type: "images",
        images: [
          { mediaType: "image/png" },
          { mediaType: "image/jpeg" },
          { mediaType: "image/webp" },
        ],
      },
    });
    expect(await parse({ images: [file([...Buffer.from("<svg onload=x>")])] })).toBe("bad-type");
    expect(await parse({ images: [file([])] })).toBe("bad-type");
  });

  it("limits the number and size of images", async () => {
    expect(await parse({ images: Array(MAX_IMAGES).fill(file(JPEG)) })).toMatchObject({ id: ID });
    expect(await parse({ images: Array(MAX_IMAGES + 1).fill(file(JPEG)) })).toBe("too-many");
    const large = file(JPEG, "image/jpeg", MAX_IMAGE_BYTES + 1);
    expect(await parse({ images: [large] })).toBe("too-large");
    const allowed = file(JPEG, "image/jpeg", MAX_IMAGE_BYTES);
    expect(await parse({ images: Array(6).fill(allowed) })).toBe("too-large");
  });

  it("takes text on its own", async () => {
    expect(await parse({ text: " Dinner at 8 " })).toMatchObject({
      travellerId: TRAVELLER,
      source: { type: "text", text: "Dinner at 8" },
    });
    expect(await parse({ text: "x".repeat(MAX_TEXT_CHARS + 1) })).toBe("too-large");
    expect(await parse({ text: "  " })).toBe("invalid");
    expect(await parse({ text: "Dinner", images: [file(JPEG)] })).toBe("invalid");
    expect(await parse({})).toBe("invalid");
    expect(await parse({ text: "Dinner", id: "1" })).toBe("invalid");
    expect(await parse({ text: "Dinner", travellerId: "" })).toBe("no-traveller");
  });

  it("refuses a body that isn't a form", async () => {
    const request = new Request("http://x/", { method: "POST", body: "{}" });
    expect(await parseUpload(request)).toBe("invalid");
  });
});

describe("readUpTo", () => {
  it("counts the bytes itself when the length isn't declared", async () => {
    let sent = 0;
    const body = new ReadableStream({
      pull(controller) {
        sent += 1024 * 1024;
        controller.enqueue(new Uint8Array(1024 * 1024));
      },
    });
    const request = new Request("http://x/", {
      method: "POST",
      body,
      duplex: "half",
    } as RequestInit);
    expect(await readUpTo(request, MAX_UPLOAD_BYTES)).toBeNull();
    expect(sent).toBeLessThan(MAX_UPLOAD_BYTES * 1.2);
  });
});

describe("uploadTime", () => {
  it("uses the uploader's clock unless it can't be right", () => {
    expect(uploadTime("2027-05-02T23:00", NOW)).toBe("2027-05-02T23:00");
    expect(uploadTime("2024-05-02T23:00", NOW)).toBe("2027-05-02T21:00");
    expect(uploadTime("tomorrow </uploaded>", NOW)).toBe("2027-05-02T21:00");
    expect(uploadTime(null, NOW)).toBe("2027-05-02T21:00");
  });
});
