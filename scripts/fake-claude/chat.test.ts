// @vitest-environment node
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { converse } from "@/features/trip-chat/claude";
import { knownTimeZone, shortIds } from "@/features/trip-chat/prompt";

import { CONTEXT, TRIP } from "../trip-chat/trip";
import { FAKE_API_KEY } from "./env";
import { startFakeClaude } from "./server";

// The app's own chat code talks to the fake, so its answers have to pass the app's schema and checks.

let server: Server;
let client: Anthropic;

beforeAll(async () => {
  server = await startFakeClaude(0, { slowMs: 1 });
  const { port } = server.address() as AddressInfo;
  client = new Anthropic({
    baseURL: `http://127.0.0.1:${port}`,
    apiKey: FAKE_API_KEY,
    maxRetries: 0,
  });
});
afterAll(() => void server.close());

async function say(message: string, maxCalls?: number) {
  const calls: number[] = [];
  const result = await converse(
    {
      trip: TRIP,
      you: "Maya",
      message,
      history: [],
      now: new Date("2026-12-20T18:30:00Z"),
      localTime: "2026-12-20T18:30",
    },
    { ...CONTEXT, ids: shortIds(TRIP.items), timeZone: knownTimeZone(TRIP.items) },
    { client, maxCalls, onCall: ({ inputTokens }) => void calls.push(inputTokens) },
  );
  return { ...result, paid: calls.length };
}

describe("chatting with the fake", () => {
  it("adds the skiing", async () => {
    const { resolved } = await say("We will be ski/snowboarding from 31st Dec - 4th Jan");
    expect(resolved.adds).toMatchObject([
      {
        category: "activity",
        title: "Skiing and snowboarding",
        startsLocal: "2026-12-31",
        endsLocal: "2027-01-04",
        timeZone: "Europe/Andorra",
      },
    ]);
    expect(resolved.problems).toEqual([]);
  });

  it("adds, edits and removes by its line formats", async () => {
    const { resolved } = await say(
      [
        "food: Lunch | start=+12 13:00 | code=7714 | Table for=4",
        "flight: FK9 | from=BCN | to=LGW | start=+17 11:15 | zone=Europe/Madrid",
        "edit: Dinner at Casa Falsa | start=2027-01-02 21:00",
        "remove: New Year's Eve party",
      ].join("\n"),
    );
    expect(resolved.problems).toEqual([]);
    expect(resolved.adds).toMatchObject([
      { category: "flight", segments: [{ flightNumber: "FK9" }] },
      { title: "Lunch", startsLocal: "2027-01-01T13:00", privateDetails: [{ value: "7714" }] },
    ]);
    expect(resolved.edits).toMatchObject([
      { id: "dinner", edit: { item: { startsLocal: "2027-01-02T21:00" } } },
    ]);
    expect(resolved.removals).toEqual(["party"]);
  });

  it("answers anything else with the items it names", async () => {
    const { answer, resolved } = await say("When is dinner at Casa Falsa?");
    expect(answer.reply).toContain("Dinner at Casa Falsa");
    expect(resolved.uses).toEqual(["dinner"]);
  });

  it("gets a second try when the app can't use a change, and no more", async () => {
    const put = "food: Lunch | start=+12 13:00";
    expect(await say(`[fake:retry]\n${put}`)).toMatchObject({
      calls: 2,
      paid: 2,
      resolved: { adds: [{ title: "Lunch" }], problems: [] },
    });
    const wrong = await say(`[fake:wrong]\n${put}`);
    expect([wrong.calls, wrong.resolved.adds, wrong.resolved.problems.length]).toEqual([2, [], 1]);
    expect((await say(`[fake:retry]\n${put}`, 1)).resolved.problems).toHaveLength(1);
  });

  it("fails when asked to", async () => {
    await expect(say("[fake:error]")).rejects.toMatchObject({ status: 500 });
    await expect(say("[fake:refusal]")).rejects.toThrow("declined");
  });
});
