import { expect, test } from "@playwright/test";

import { createTrip, openTrip } from "./trip";

test("name a trip on the landing page, create it and land on its dashboard", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("One trip page.");

  await page.getByLabel("Start with a name").fill("Ski Trip 2027");
  await page.getByRole("button", { name: "Create a trip" }).first().click();
  await expect(page).toHaveURL(/\/trips\/new$/);
  await expect(page.getByRole("textbox", { name: "Trip name" })).toHaveValue("Ski Trip 2027");

  await page.getByLabel("Your name").fill("Kieran");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("textbox", { name: "Where" }).fill("Chamonix");

  // The browser's own back button goes back a step, with the answers still there.
  await page.goBack();
  await expect(page.getByLabel("Your name")).toHaveValue("Kieran");
  await page.goForward();
  await expect(page.getByRole("textbox", { name: "Where" })).toHaveValue("Chamonix");
  await page.getByRole("button", { name: "Next" }).click();

  await page.getByRole("textbox", { name: "Names" }).fill("Sam, Aoife");
  await page.getByRole("button", { name: "Create this trip" }).click();
  await expect(page).toHaveURL(/\/trip\/ski-trip-2027-[a-z0-9]{5}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ski Trip 2027");
  const slug = new URL(page.url()).pathname.split("/").pop();
  await expect(page.getByText(`https://celtivo.com/trip/${slug}`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  // The organiser said who they are, so isn't asked.
  await expect(page.getByRole("button", { name: "You're Kieran" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/^ski-trip-2027-kieran-[a-z0-9]{8}@celtivo\.space$/)).toBeVisible();

  // Going back offers a new trip, not the one just made.
  await page.goBack();
  await expect(page.getByRole("textbox", { name: "Trip name" })).toHaveValue("");
  await expect(page).toHaveURL(/\/trips\/new$/);
});

test("a friend opens the link, says who they are and is remembered", async ({ page, request }) => {
  const created = await request.post("/api/trips", {
    data: { name: "Lisbon", you: "Kieran", others: ["Sam"] },
  });
  const { slug } = await created.json();

  await page.goto(`/trip/${slug}`);
  const dialog = page.getByRole("dialog", { name: "Who are you?" });
  await dialog.getByRole("button", { name: "Sam" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/^lisbon-sam-[a-z0-9]{8}@celtivo\.space$/)).toBeVisible();

  await page.reload();
  await expect(page.getByText("You're Sam")).toBeVisible();
  await expect(dialog).toBeHidden();

  // Someone the organiser forgot.
  await page.getByRole("button", { name: "You're Sam" }).click();
  await dialog.getByLabel(/Not on the list/).fill("Aoife");
  await dialog.getByRole("button", { name: "That's me" }).click();
  await expect(page.getByText("You're Aoife")).toBeVisible();
  await expect(page.getByText("3 people")).toBeVisible();
});

test("a page left open shows changes to who's going", async ({ page, request }) => {
  const created = await request.post("/api/trips", {
    data: { name: "Lisbon", you: "Kieran", others: ["Sam"] },
  });
  const { slug } = await created.json();
  await page.goto(`/trip/${slug}`);
  await page.getByRole("dialog").getByRole("button", { name: "Sam" }).click();
  await expect(page.getByText("2 people")).toBeVisible();

  await request.post(`/api/trips/${slug}/travellers`, { data: { name: "Aoife" } });
  // The next check can be 15 seconds away.
  await expect(page.getByText("3 people")).toBeVisible({ timeout: 25_000 });
});

test("an empty trip opens the right kind of upload", async ({ page, request }) => {
  await openTrip(page, await createTrip(request));

  await page.getByRole("button", { name: "Paste" }).click();
  const dialog = page.getByRole("dialog", { name: "Add something" });
  await expect(dialog.getByLabel(/^Paste a message/)).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Choose" }).click();
  await expect(dialog.getByRole("radio", { name: "Images" })).toBeChecked();
});

test("the landing page has no horizontal scroll", async ({ page }) => {
  await page.goto("/");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("nothing is wider than a small phone", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const slug = await createTrip(request);
  for (const path of ["/", "/trips/new", "/nowhere", `/trip/${slug}`]) {
    await page.goto(path);
    await expect(page.getByRole("link", { name: "Celtivo", exact: true }).first()).toBeAttached();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, path).toBeLessThanOrEqual(320);
  }
});
