import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { addText, createTrip, openTrip } from "./trip";

// Pictures of the trip page to look through, not to compare: they change with the clock. They're in the
// HTML report, and in test-results/.

test("the empty trip", async ({ page, request }, info) => {
  const slug = await createTrip(request);
  await page.goto(`/trip/${slug}`);
  await expect(page.getByRole("dialog", { name: "Who are you?" })).toBeVisible();
  await capture(page, info, "who-are-you", { fullPage: false });
  await openTrip(page, slug);
  await capture(page, info, "empty");
});

// Sample trips from scripts/fake-claude/seed.ts. Nothing may change them here.
for (const { name, slug } of [
  { name: "upcoming", slug: "fake-upcoming" },
  { name: "mid-trip", slug: "fake-mid-trip" },
  { name: "ski", slug: "fake-ski" },
]) {
  test(`the sample trip: ${name}`, async ({ page }, info) => {
    await openTrip(page, slug, "Maya");
    await expect(page.getByRole("region", { name: /^(On now|Up next|Today)$/ })).toBeVisible();
    await capture(page, info, name);
  });
}

test("checking an upload", async ({ page, request }, info) => {
  await openTrip(page, await createTrip(request));
  await addText(page, "[fake:several]");
  await expect(page.getByRole("dialog", { name: "Is this right?" })).toBeVisible();
  await capture(page, info, "review", { fullPage: false });
});

test("an upload to put right", async ({ page, request }, info) => {
  await openTrip(page, await createTrip(request));
  await addText(page, "[fake:check]");
  await expect(page.getByText("Ends before it starts")).toBeVisible();
  await capture(page, info, "needs-checking", { fullPage: false });
});

test("editing, deleting and undoing", async ({ page, request }, info) => {
  await openTrip(page, await createTrip(request));
  await addText(page, "[fake:several]");
  const review = page.getByRole("dialog", { name: "Is this right?" });
  await review.getByRole("button", { name: "Add to trip" }).click();
  await expect(review).toBeHidden();

  const card = page.locator("[data-live]").filter({ hasText: "Check in to Hotel Falso" }).first();
  await card.getByText("Details", { exact: true }).click();
  await capture(page, info, "details-open");
  await card.getByRole("button", { name: "Edit Hotel Falso" }).click();
  const form = page.getByRole("dialog", { name: "Edit" });
  await expect(form.getByRole("button", { name: "Save" })).toBeVisible();
  await capture(page, info, "edit", { fullPage: false });
  await form.getByRole("button", { name: "Change booking reference" }).click();
  await capture(page, info, "edit-hidden", { fullPage: false });
  await form.getByRole("button", { name: "Close" }).click();
  await capture(page, info, "edit-unsaved", { fullPage: false });
  await form.getByRole("button", { name: "Keep editing" }).click();
  await form.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("button", { name: "Undo deleting Hotel Falso" })).toBeVisible();
  await expect(card).toHaveCount(0);
  await capture(page, info, "deleted", { fullPage: false });
});

async function capture(page: Page, info: TestInfo, name: string, { fullPage = true } = {}) {
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage, animations: "disabled" });
  await info.attach(name, { path, contentType: "image/png" });
}
