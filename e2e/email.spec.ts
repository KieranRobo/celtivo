import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";

import { expect, test, type Page } from "@playwright/test";

import { APP_URL, e2eEnv } from "./settings";
import { createTrip, openTrip } from "./trip";

/** An open page can take 15 seconds to look for changes. */
const NEXT_CHECK = { timeout: 30_000 };

test("a forwarded email arrives on the open page", async ({ page, request }) => {
  await openTrip(page, await createTrip(request));
  await expect(page.getByRole("heading", { name: "Nothing booked yet" })).toBeVisible();

  await forward("scripts/fake-claude/samples/booking.eml", await addressOn(page));

  await expect(page.getByRole("heading", { name: "Check in to Hostal Ficticio" })).toBeVisible(
    NEXT_CHECK,
  );
  await expect(page.getByRole("heading", { name: "Cooking class" })).toBeVisible();
  const email = page.getByRole("region", { name: "Forwarded emails" }).getByRole("listitem");
  await expect(email).toContainText("Fwd: Your invented booking");
  await expect(email).toContainText("Added by Sam");
  // Its door code and reference are for whoever booked it.
  await expect(page.locator("body")).not.toContainText(/6180|SAMPLE-5501/);
});

test("an item from an email that can't be right is marked", async ({ page, request }, info) => {
  await openTrip(page, await createTrip(request));
  await forward(
    await emailSaying("[fake:check]", info.outputPath("check.eml")),
    await addressOn(page),
  );

  const lead = page.getByRole("region", { name: "Up next" });
  await expect(lead.getByRole("heading")).toHaveText("Kayak tour", NEXT_CHECK);
  await expect(lead).toContainText("Check this");
});

test("an email Claude can't read says so", async ({ page, request }, info) => {
  await openTrip(page, await createTrip(request));
  // A 400 isn't tried again.
  const file = await emailSaying("[fake:error-400]", info.outputPath("error.eml"));
  await forward(file, await addressOn(page));

  const emails = page.getByRole("region", { name: "Forwarded emails" });
  await expect(emails.getByText("Couldn't read")).toBeVisible(NEXT_CHECK);
  await expect(page.getByRole("heading", { name: "Nothing booked yet" })).toBeVisible();
});

const addressOn = (page: Page) =>
  page.getByText(/^lisbon-sam-[a-z0-9]{8}@celtivo\.space$/).innerText();

/** `pnpm inbound:send`, which does what the Email Worker does. */
async function forward(file: string, address: string) {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["scripts/inbound-send.ts", file, address],
    { env: { ...process.env, ...e2eEnv(), APP_URL } },
  );
  expect(stdout.trim()).toBe("stored");
}

async function emailSaying(body: string, file: string) {
  await writeFile(file, `From: Sam <sam@example.com>\nSubject: Fwd: Booking\n\n${body}\n`);
  return file;
}
