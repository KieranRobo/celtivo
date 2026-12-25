import { expect, test } from "@playwright/test";

import { openTrip } from "./trip";

// The ski trip from scripts/fake-claude/seed.ts, which starts five days from today. Nothing may change it here.
test("a day of travel reads as one journey, on any screen", async ({ page }) => {
  await openTrip(page, "fake-ski", "Maya");

  const flight = page.getByRole("region", { name: "Up next" });
  await expect(flight.getByRole("heading")).toHaveText("LGW to BCN");
  await expect(flight).toContainText("London Gatwick");
  await expect(flight).toContainText("Barcelona");
  await expect(page.getByText("1 h 35 min until the coach")).toBeVisible();
  await expect(page.getByRole("region", { name: "After that" })).toContainText("Fake Coaches");
  await expect(page.getByText("After you arrive")).toBeVisible();
  await expect(page.getByText("Nothing booked", { exact: true })).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Arrivals" })).toHaveCount(0);

  // Opening one card's details leaves the others the size they were.
  const height = async () => (await flight.boundingBox())!.height;
  const before = await height();
  await page.getByRole("region", { name: "After that" }).getByText("Details").click();
  await expect(page.getByText("One bag and one pair of skis each")).toBeVisible();
  expect(await height()).toBe(before);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
