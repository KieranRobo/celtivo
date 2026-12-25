// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import nextEnv from "@next/env";
import Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { parseEmail } from "@/features/extraction/email";
import { claudeItemReader } from "@/features/extraction/items/claude";
import { extractItems } from "@/features/extraction/items/extract";
import type { ExtractionSource } from "@/features/extraction/items/prompt";
import { claudePageComposer } from "@/features/trip-page/claude";

import { assertFakeEnv, FAKE_API_KEY, fakeEnv } from "./env";
import { startFakeClaude } from "./server";

// The app's own readers talk to the fake through the real SDK, so its answers have to pass the app's
// schemas and checks.

const databaseUrl = "postgres://celtivo:celtivo@localhost:5432/celtivo_fake";
const samples = path.join(import.meta.dirname, "samples");
let server: Server;
let baseURL: string;

beforeAll(async () => {
  server = await startFakeClaude(0, { slowMs: 1 });
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());

const client = (apiKey = FAKE_API_KEY) => new Anthropic({ baseURL, apiKey, maxRetries: 0 });
const read = (source: ExtractionSource) =>
  extractItems(source, { read: claudeItemReader(client()) });
const readText = (text: string) => read({ type: "text", text, uploadedAt: "2027-06-09T18:52" });
const readImage = async (name: string) =>
  read({
    type: "images",
    images: [
      {
        mediaType: "image/png",
        data: new Uint8Array(await readFile(path.join(samples, `${name}.png`))),
      },
    ],
    uploadedAt: "2027-06-09T18:52",
  });

describe("reading", () => {
  it("turns each line into an item, the same way every time", async () => {
    const text = [
      "Booked these!",
      "food: Casa Falsa | start=+2 20:30 | zone=Europe/Madrid | where=Plaza 3 | Table for=6",
      "stay: Hotel Falso | start=2027-06-11 | ref=ABC1234 | code=7714 | price=384.00 EUR",
      "flight: FK1 | from=LGW | to=AGP | start=+1 09:10 | zone=Europe/London | ref=F1 | people=Sam, Jo",
      "flight: FK2 | from=AGP | to=LGW | start=+4 18:00 | zone=Europe/Madrid | ref=F1",
    ].join("\n");
    const { items, uncertain, missing } = await readText(text);

    expect(items).toMatchObject([
      {
        category: "flight",
        people: ["Sam", "Jo"],
        segments: [{ flightNumber: "FK1" }, { flightNumber: "FK2" }],
      },
      {
        category: "food",
        title: "Casa Falsa",
        startsLocal: "2027-06-11T20:30",
        startsAt: "2027-06-11T18:30:00.000Z",
        location: "Plaza 3",
        details: [{ label: "Table for", value: "6" }],
      },
      {
        category: "stay",
        startsLocal: "2027-06-11",
        reference: "ABC1234",
        privateDetails: [{ label: "Code", value: "7714" }],
        price: { minor: 38400, currency: "EUR" },
      },
    ]);
    expect([...uncertain, ...missing, ...items.flatMap((item) => item.issues)]).toEqual([]);
    expect((await readText(text)).items).toEqual(items);
  });

  it("makes one item of any other text, and says it's a guess", async () => {
    const { items, uncertain } = await readText("Dinner at Casa Falsa on 2027-06-12 at 20:30");
    expect(items).toMatchObject([{ category: "food", startsLocal: "2027-06-12T20:30" }]);
    expect(uncertain).toHaveLength(1);
  });

  it("answers each trigger, in text or by an image's size", async () => {
    for (const readCase of [(name: string) => readText(`Hello [fake:${name}]`), readImage]) {
      expect((await readCase("several")).items).toHaveLength(3);
      expect((await readCase("check")).items).toMatchObject([
        { issues: ["ends before it starts"] },
      ]);
      expect((await readCase("nothing")).items).toEqual([]);
      expect((await readCase("missing")).missing).toEqual(["stay: Hotel Falso"]);
      await expect(readCase("error")).rejects.toMatchObject({ status: 500 });
      await expect(readCase("refusal")).rejects.toThrow("declined");
    }
    await expect(readText("[fake:error-400]")).rejects.toMatchObject({ status: 400 });
    expect((await readText("[fake:slow] [fake:several]")).items).toHaveLength(3);
    expect((await readImage("one-item")).items).toHaveLength(1);
  });

  it("reads the sample email", async () => {
    const email = await parseEmail(
      new Uint8Array(await readFile(path.join(samples, "booking.eml"))),
    );
    const { items } = await read({ type: "email", email });
    expect(items).toMatchObject([{ title: "Hostal Ficticio" }, { title: "Cooking class" }]);
    expect(items.flatMap((item) => item.issues)).toEqual([]);
  });
});

// Goes with page-plan.ts.
it("arranges a page that passes the app's checks", async () => {
  const item = { id: "a", category: "food" as const, kind: "food", title: "Dinner", summary: null };
  const { plan, issues, leftOut } = await claudePageComposer(client())({
    trip: { name: "Trip", destination: null },
    items: [
      {
        ...item,
        provider: null,
        location: null,
        startsLocal: null,
        endsLocal: null,
        timeZone: null,
        endTimeZone: null,
        startsAt: null,
        people: [],
        addedBy: null,
        details: [],
        legs: [],
        needsCheck: false,
        duplicateNote: null,
      },
    ],
    previous: null,
    now: new Date("2027-06-09"),
    hide: (text) => text,
  });
  expect(plan.blocks.map((block) => block.type)).toEqual(["timeline", "checklist"]);
  expect([...issues, ...leftOut]).toEqual([]);
});

describe("staying away from the real API and data", () => {
  const good = fakeEnv({ fakePort: 4010, databaseUrl });

  it("refuses any key but its own", async () => {
    const reader = claudeItemReader(client("another-key"));
    await expect(
      reader({ type: "text", text: "Hi", uploadedAt: "2027-06-09T18:52" }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("wins over .env.local", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "fake-claude-"));
    const lines = Object.keys(good).map((name) => `${name}=from-env-local`);
    await writeFile(path.join(folder, ".env.local"), [...lines, "OTHER=read"].join("\n"));
    for (const [name, value] of Object.entries(good)) vi.stubEnv(name, value);
    // Next skips .env.local when testing.
    vi.stubEnv("NODE_ENV", "development");
    try {
      nextEnv.loadEnvConfig(folder, true);
      expect(process.env).toMatchObject({ ...good, OTHER: "read" });
    } finally {
      delete process.env.OTHER;
      vi.unstubAllEnvs();
      await rm(folder, { recursive: true });
    }
  });

  it("accepts only a local fake, the dummy key and a local _fake database", () => {
    expect(() => assertFakeEnv(good)).not.toThrow();
    for (const wrong of [
      { ANTHROPIC_BASE_URL: undefined },
      { ANTHROPIC_BASE_URL: "https://api.anthropic.com" },
      { ANTHROPIC_BASE_URL: "http://localhost.example.com:4010" },
      { ANTHROPIC_API_KEY: "another-key" },
      { ANTHROPIC_AUTH_TOKEN: "token" },
      { DATABASE_URL: undefined },
      { DATABASE_URL: "postgres://u:p@db.example.com:5432/celtivo_fake" },
      { DATABASE_URL: "postgres://u:p@localhost:5432/celtivo" },
      { DATABASE_URL: `${databaseUrl}?host=db.example.com` },
    ]) {
      expect(() => assertFakeEnv({ ...good, ...wrong }), JSON.stringify(wrong)).toThrow();
    }
  });
});
