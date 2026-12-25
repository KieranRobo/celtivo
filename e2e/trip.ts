import { expect, type APIRequestContext, type Page } from "@playwright/test";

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
