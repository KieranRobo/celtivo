import { expect, test } from "@playwright/test";

test("name a trip on the landing page, create it and land on its dashboard", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Nine friends. One trip.");

  await page.getByLabel("Start by naming it").fill("Ski Trip 2027");
  await expect(page.getByText("celtivo.com/trip/ski-trip-2027")).toBeVisible();

  await page.getByRole("button", { name: "Create trip →" }).first().click();
  await expect(page).toHaveURL(/\/trips\/new$/);
  await expect(page.getByRole("textbox", { name: "Trip name" })).toHaveValue("Ski Trip 2027");

  await page.getByLabel("Your name").fill("Kieran");
  await page.getByLabel(/^Who else is going/).fill("Sam, Aoife");
  await page.getByRole("button", { name: "Create Ski Trip 2027" }).click();
  await expect(page).toHaveURL(/\/trip\/ski-trip-2027-[a-z0-9]{5}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ski Trip 2027");
  const slug = new URL(page.url()).pathname.split("/").pop();
  await expect(page.getByText(`https://celtivo.com/trip/${slug}`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  // The organiser said who they are, so isn't asked.
  await expect(page.getByRole("button", { name: "You're Kieran" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/^ski-trip-2027-kieran-[a-z0-9]{8}@celtivo\.space$/)).toBeVisible();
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

test("the landing page has no horizontal scroll", async ({ page }) => {
  await page.goto("/");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
