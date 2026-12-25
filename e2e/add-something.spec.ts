import { expect, test } from "@playwright/test";

import { addImage, addText, createTrip, openTrip } from "./trip";

test("paste text, correct what was read and add it to the trip", async ({
  page,
  request,
  browser,
}) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await addText(
    page,
    "food: Dinner at Casa Falsa | start=+1 20:30 | zone=Europe/Madrid | where=Plaza Inventada 3 | ref=HIDE1234 | Table for=4",
  );

  const review = page.getByRole("dialog", { name: "Is this right?" });
  const item = review.getByRole("region");
  await expect(item.getByRole("heading")).toHaveText("Dinner at Casa Falsa");
  await expect(item).toContainText("20:30 (Madrid time)");
  await expect(item).toContainText("HIDE1234");

  await item.getByRole("button", { name: "Edit" }).click();
  await item.getByLabel("Title").fill("Dinner at Casa Nueva");
  await item.getByLabel("Starts at").fill("21:15");
  await item.getByRole("button", { name: "Done" }).click();
  await expect(item).toContainText("21:15 (Madrid time)");
  await review.getByRole("button", { name: "Add to trip" }).click();

  await expect(review).toBeHidden();
  await expect(page.getByText("Added 1 item to the trip.")).toBeVisible();

  // What a friend on another device sees, so it isn't only in this page.
  const friend = await browser.newContext();
  const friendPage = await friend.newPage();
  await openTrip(friendPage, slug, "Alex");
  for (const shown of [page, friendPage]) {
    const lead = shown.getByRole("region", { name: "Up next" });
    await expect(lead.getByRole("heading")).toHaveText("Dinner at Casa Nueva");
    await expect(lead).toContainText("21:15");
    await expect(lead).toContainText("Plaza Inventada 3");
    await expect(shown.locator("body")).not.toContainText("HIDE1234");
  }
  await friend.close();
});

test("add an image", async ({ page, request }) => {
  await openTrip(page, await createTrip(request));
  await addImage(page, "one-item");

  const review = page.getByRole("dialog", { name: "Is this right?" });
  await expect(review).toContainText("We didn't read a booking reference");
  await review.getByRole("button", { name: "Add to trip" }).click();

  await expect(review).toBeHidden();
  await expect(page.getByRole("region", { name: "Up next" }).getByRole("heading")).toHaveText(
    "Plan from a 640 × 400 image",
  );
});

test("leave out one of several items", async ({ page, request }) => {
  await openTrip(page, await createTrip(request));
  await addImage(page, "several");

  const review = page.getByRole("dialog", { name: "Is this right?" });
  await expect(review.getByRole("region")).toHaveCount(3);
  await review
    .getByRole("region", { name: "Dinner at Casa Falsa" })
    .getByRole("checkbox", { name: "Add this one" })
    .uncheck();
  await review.getByRole("button", { name: "Add to trip" }).click();

  await expect(page.getByText("Added 2 items to the trip.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "LGW to AGP" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Check in to Hotel Falso" })).toBeVisible();
  await expect(page.getByText("Dinner at Casa Falsa")).toHaveCount(0);
});

test("an item that can't be right has to be corrected first", async ({ page, request }) => {
  await openTrip(page, await createTrip(request));
  await addText(page, "[fake:check]");

  const review = page.getByRole("dialog", { name: "Is this right?" });
  await expect(review).toContainText("The end time: it's before the start");
  await expect(review).toContainText("Ends before it starts");
  await review.getByRole("button", { name: "Add to trip" }).click();
  await expect(review).toContainText("Some details need putting right first");

  await review.getByLabel("Ends at").fill("20:00");
  await review.getByRole("button", { name: "Add to trip" }).click();
  await expect(review).toBeHidden();
  const lead = page.getByRole("region", { name: "Up next" });
  await expect(lead.getByRole("heading")).toHaveText("Kayak tour");
  await expect(lead).toContainText("18:00 to 20:00");
  await expect(lead).not.toContainText("Check this");
});

test("say when nothing was found, and start again", async ({ page, request }) => {
  await openTrip(page, await createTrip(request));
  await addText(page, "See you all there! [fake:nothing]");

  const outcome = page.getByRole("dialog", { name: "Nothing found" });
  await expect(outcome.getByRole("alert")).toContainText("We didn't see a confirmed plan");
  await outcome.getByRole("button", { name: "Start again" }).click();
  const compose = page.getByRole("dialog", { name: "Add something" });
  await expect(compose.getByRole("button", { name: "Read it" })).toBeVisible();
  await compose.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("heading", { name: "Nothing booked yet" })).toBeVisible();
});

test("say when Claude's API fails, and let them try again", async ({ page, request }) => {
  await openTrip(page, await createTrip(request));
  await addText(page, "Dinner [fake:error]");

  const outcome = page.getByRole("dialog", { name: "Something went wrong" });
  await expect(outcome.getByRole("alert")).toContainText("nothing was added");
  await outcome.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("dialog", { name: "Reading it…" })).toBeVisible();
  await expect(outcome).toBeVisible();
  await outcome.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("heading", { name: "Nothing booked yet" })).toBeVisible();
});
