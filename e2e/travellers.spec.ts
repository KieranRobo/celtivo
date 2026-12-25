import { expect, test } from "@playwright/test";

import { createTrip, openTrip } from "./trip";

test("add, rename and remove people", async ({ page, request }) => {
  await openTrip(page, await createTrip(request, ["Sam", "Jo"]), "Alex");
  const list = page.getByRole("region", { name: /^Who's going/ });
  await list.getByRole("button", { name: "Edit" }).click();

  await list.getByLabel("Add someone").fill("Aoife");
  await list.getByRole("button", { name: "Add", exact: true }).click();
  await expect(list.getByLabel("Name of Aoife")).toBeVisible();

  await list.getByLabel("Name of Sam").fill("Samira");
  await list.getByRole("button", { name: "Save" }).click();
  await expect(list.getByLabel("Name of Samira")).toBeVisible();

  await list.getByRole("button", { name: "Remove Jo" }).click();
  await list.getByRole("button", { name: "Yes, remove" }).click();
  await expect(list.getByLabel("Name of Jo")).toHaveCount(0);

  await list.getByRole("button", { name: "Done" }).click();
  const names = ["Alex (you)", "Aoife", "Samira"];
  await expect(list.getByRole("listitem")).toHaveText(names);
  await page.reload();
  await expect(list.getByRole("listitem")).toHaveText(names);
});

test("two people can't share a name", async ({ page, request }) => {
  await openTrip(page, await createTrip(request, ["Sam", "Jo"]), "Alex");
  const list = page.getByRole("region", { name: /^Who's going/ });
  await list.getByRole("button", { name: "Edit" }).click();

  await list.getByLabel("Add someone").fill("sam");
  await list.getByRole("button", { name: "Add", exact: true }).click();
  await expect(list.getByRole("alert")).toBeVisible();
  await list.getByRole("button", { name: "Done" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(3);
});

test("someone taken off the trip is asked who they are again", async ({ page, request }) => {
  const slug = await createTrip(request);
  await openTrip(page, slug, "Sam");
  const list = page.getByRole("region", { name: /^Who's going/ });
  await list.getByRole("button", { name: "Edit" }).click();
  await list.getByRole("button", { name: "Remove Sam" }).click();
  await list.getByRole("button", { name: "Yes, remove" }).click();

  const dialog = page.getByRole("dialog", { name: "Who are you?" });
  await expect(dialog.getByRole("button", { name: "Alex" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Sam" })).toHaveCount(0);
});
