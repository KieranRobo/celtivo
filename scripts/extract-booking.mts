// Reads trip items from emails, screenshots and text files without the database, printing what
// each one yields and costs:
//
//   pnpm extract fixtures/emails/*.eml
//   pnpm extract --destination "Málaga, Spain" --time-zone Europe/Madrid shot.png chat.txt
//   pnpm extract --together page-1.png page-2.png     one booking across several images
//
// Every file is one Claude call (two if part of a booking came back missing), using
// ANTHROPIC_API_KEY from .env.local; set EXTRACTION_MODEL to compare models. Real bookings hold
// personal data: keep them in fixtures/emails/, which is gitignored.
//
// This runs the general extractor (features/extraction/items). The deployed job still uses the
// flight pipeline until phase 2c's storage lands.

import { readFile, stat } from "node:fs/promises";
import { extname } from "node:path";
import { parseArgs } from "node:util";

import nextEnv from "@next/env";

import { costInDollars } from "@/features/extraction/cost";
import { parseEmail } from "@/features/extraction/email";
import { claudeItemReader } from "@/features/extraction/items/claude";
import { extractItems } from "@/features/extraction/items/extract";
import type { ExtractionSource, ImageMediaType } from "@/features/extraction/items/prompt";
import { isTimeZone, normalizeLocalTime } from "@/features/extraction/time";

nextEnv.loadEnvConfig(process.cwd());

const USAGE = `Usage: pnpm extract [options] <file> [more files …]

Files: .eml, .png, .jpg, .jpeg, .webp, .txt, .md

  --destination <place>    where the trip goes, e.g. "Málaga, Spain"
  --time-zone <zone>       the destination's time zone, e.g. Europe/Madrid
  --dates <text>           the trip's dates, e.g. "11 to 14 June 2027"
  --uploaded <local time>  when images and text were shared, e.g. 2027-05-02T22:14
                           (default: when each file was last modified)
  --together               read all the images as one upload`;

const IMAGE_TYPES: Record<string, ImageMediaType> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

function fail(message: string): never {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(1);
}

function parseCommandLine() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        destination: { type: "string" },
        "time-zone": { type: "string" },
        dates: { type: "string" },
        uploaded: { type: "string" },
        together: { type: "boolean", default: false },
      },
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

const { values: options, positionals: files } = parseCommandLine();
const timeZone = options["time-zone"];
if (files.length === 0) fail("No files given.");
if (timeZone && !isTimeZone(timeZone)) fail(`Unknown time zone "${timeZone}".`);
if (options.uploaded && !normalizeLocalTime(options.uploaded)) {
  fail(`--uploaded must look like 2027-05-02T22:14, not "${options.uploaded}".`);
}

const isImage = (file: string) => extname(file).toLowerCase() in IMAGE_TYPES;
const images = files.filter(isImage);
const groups = options.together
  ? [...(images.length > 0 ? [images] : []), ...files.filter((f) => !isImage(f)).map((f) => [f])]
  : files.map((file) => [file]);

/** A file's modified time on this machine's clock, "2027-05-02T22:14". */
async function uploadedAt(file: string): Promise<string> {
  if (options.uploaded) return options.uploaded;
  const { mtime } = await stat(file);
  const local = new Date(mtime.getTime() - mtime.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

async function readSource(group: string[]): Promise<ExtractionSource> {
  const [file] = group;
  const extension = extname(file).toLowerCase();
  if (isImage(file)) {
    return {
      type: "images",
      images: await Promise.all(
        group.map(async (path) => ({
          mediaType: IMAGE_TYPES[extname(path).toLowerCase()],
          data: new Uint8Array(await readFile(path)),
        })),
      ),
      uploadedAt: await uploadedAt(file),
    };
  }
  if (extension === ".eml") {
    return { type: "email", email: await parseEmail(new Uint8Array(await readFile(file))) };
  }
  if (extension === ".txt" || extension === ".md") {
    return {
      type: "text",
      text: (await readFile(file, "utf8")).trim(),
      uploadedAt: await uploadedAt(file),
    };
  }
  const hint =
    extension === ".heic" ? " (convert it: sips -s format jpeg in.heic --out out.jpg)" : "";
  throw new Error(`can't read ${extension || "a file with no extension"}${hint}`);
}

const cents = (dollars: number | undefined) =>
  dollars === undefined ? "price unknown" : `${(dollars * 100).toFixed(3)}¢`;

const read = claudeItemReader();
const trip = { destination: options.destination, timeZone, dates: options.dates };
let failures = 0;
let flagged = 0;
let total: number | undefined = 0;

for (const group of groups) {
  const name = group.join(" + ");
  try {
    const started = Date.now();
    const source = await readSource(group);
    const { items, uncertain, missing, usage, calls } = await extractItems(source, { read, trip });
    const cost = costInDollars(usage, calls);
    total = cost === undefined || total === undefined ? undefined : total + cost;
    if (missing.length > 0 || items.some((item) => item.issues.length > 0)) flagged++;

    console.log(
      `\n${name}: ${items.length} item(s) · ${usage.model} · ${usage.inputTokens} in / ${usage.outputTokens} out · ${cents(cost)} · ${((Date.now() - started) / 1000).toFixed(1)}s${calls > 1 ? " · retried" : ""}`,
    );
    if (source.type !== "email") console.log(`  uploaded: ${source.uploadedAt}`);
    for (const part of missing) console.log(`  ! listed but not filled in: ${part}`);
    for (const note of uncertain) console.log(`  ? ${note}`);
    for (const item of items) {
      for (const issue of item.issues) console.log(`  ! ${issue}`);
      console.log(JSON.stringify(item, null, 2));
    }
  } catch (error) {
    failures++;
    console.error(`\n${name}: failed`, error);
  }
}

console.log(
  `\n${groups.length} read · ${flagged} with something to check · ${failures} failed · ${cents(total)} in total`,
);
process.exit(failures > 0 ? 1 : 0);
