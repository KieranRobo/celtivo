import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";

import { expect, type Page } from "@playwright/test";

import { APP_URL, e2eEnv } from "./settings";

/** An open page can take 15 seconds to look for changes. */
export const NEXT_CHECK = { timeout: 30_000 };

export const addressOn = (page: Page) =>
  page.getByText(/^lisbon-sam-[a-z0-9]{8}@celtivo\.space$/).innerText();

/** `pnpm inbound:send`, which does what the Email Worker does. */
export async function forward(file: string, address: string) {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["scripts/inbound-send.ts", file, address],
    { env: { ...process.env, ...e2eEnv(), APP_URL } },
  );
  expect(stdout.trim()).toBe("stored");
}

export async function emailSaying(body: string, file: string) {
  await writeFile(file, `From: Sam <sam@example.com>\nSubject: Fwd: Booking\n\n${body}\n`);
  return file;
}
