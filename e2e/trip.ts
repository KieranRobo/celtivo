import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { Client } from "pg";

import { e2eEnv } from "./settings";

/** A trip of the test's own, so that no test depends on another. */
export async function createTrip(request: APIRequestContext, others = ["Sam"]): Promise<string> {
  const created = await request.post("/api/trips", {
    data: { name: "Lisbon", you: "Alex", others },
  });
  expect(created.status()).toBe(201);
  return (await created.json()).slug;
}

/** Opens a trip and says who's looking. */
export async function openTrip(page: Page, slug: string, name = "Sam") {
  await page.goto(`/trip/${slug}`);
  await page
    .getByRole("dialog", { name: "Who are you?" })
    .getByRole("button", { name, exact: true })
    .click();
  await expect(page.getByRole("button", { name: `You're ${name}` })).toBeVisible();
}

export async function addText(page: Page, text: string) {
  const dialog = await openAdd(page);
  await dialog.getByRole("radio", { name: "Text" }).click();
  await dialog.getByLabel(/^Paste a message/).fill(text);
  await dialog.getByRole("button", { name: "Read it" }).click();
}

/** Adds one of the fake Claude's sample images, whose size says what it finds. */
export async function addImage(page: Page, sample: string) {
  const dialog = await openAdd(page);
  await dialog
    .getByLabel("Choose images")
    .setInputFiles(`scripts/fake-claude/samples/${sample}.png`);
  await dialog.getByRole("button", { name: "Read it" }).click();
}

async function openAdd(page: Page) {
  await page.getByRole("button", { name: "Add something" }).click();
  return page.getByRole("dialog", { name: "Add something" });
}

/** Adds one item, in the fake Claude's line format. */
export async function add(page: Page, text: string) {
  await addText(page, text);
  const review = page.getByRole("dialog", { name: "Is this right?" });
  await review.getByRole("button", { name: "Add to trip" }).click();
  await expect(review).toBeHidden();
}

/** Opens an item's form from the board, by its title or by a heading it has there. */
export async function openForm(page: Page, title: string, heading?: string) {
  const card = page
    .locator("[data-live]")
    .filter({ has: page.getByRole("heading", { name: heading ?? /./ }) })
    .filter({ has: page.getByRole("button", { name: `Edit ${title}`, includeHidden: true }) })
    .first();
  // An item with nothing else to say has its Edit in the open.
  await expect(card).toBeVisible();
  const details = card.getByText("Details", { exact: true });
  if (await details.isVisible()) await details.click();
  await card
    .getByRole("button", { name: `Edit ${title}` })
    .last()
    .click();
  const form = page.getByRole("dialog", { name: "Edit" });
  await expect(form.getByRole("button", { name: "Save" })).toBeVisible();
  return form;
}

/** Asks the tests' own database, which `e2eEnv` has made sure is on this machine. */
export async function query(text: string, values: unknown[]): Promise<Record<string, unknown>[]> {
  const client = new Client({ connectionString: e2eEnv().DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(text, values)).rows;
  } finally {
    await client.end();
  }
}
