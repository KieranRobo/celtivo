import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";

import { expect, type Page } from "@playwright/test";

import { APP_URL, e2eEnv } from "./settings";
import { query } from "./trip";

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

/** `pnpm inbound:reread`, and waits for the app to have done it. */
export async function reread(slug: string) {
  const email = `select e.id, e.status, e.processed_at from inbound_emails e
                   join trips t on t.id = e.trip_id where t.slug = $1`;
  const [before] = await query(email, [slug]);
  await promisify(execFile)("pnpm", ["inbound:reread", String(before.id)], {
    env: { ...process.env, ...e2eEnv() },
  });
  await expect
    .poll(async () => {
      const [now] = await query(email, [slug]);
      return now.status === "extracted" && Number(now.processed_at) > Number(before.processed_at);
    }, NEXT_CHECK)
    .toBe(true);
}
