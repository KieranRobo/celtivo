import { expect, test } from "@playwright/test";
import { Client } from "pg";

import { e2eEnv } from "./settings";
import { addText, createTrip, openTrip } from "./trip";

// Every number here is invented.
const PRIVATE = /B0000000|PR00000/;

test("ticket numbers in an item stored earlier never leave the server", async ({
  page,
  request,
}) => {
  const slug = await createTrip(request);
  await storeCoach(slug);

  const response = await request.get(`/trip/${slug}`);
  const html = await response.text();
  expect(html).toContain("Coach to the hotel");
  expect(html).not.toMatch(PRIVATE);

  await openTrip(page, slug);
  await page.getByText("Details", { exact: true }).first().click();
  const board = page.locator("body");
  await expect(board).toContainText("Ticket numbers are [hidden].");
  await expect(board).toContainText("Bus stop: 20512");
  await expect(board).not.toContainText("Voucher");

  // Someone uploading the same coach is offered this one by its title.
  await addText(page, "transport: Coach | start=2099-06-11 10:30 | zone=Europe/Madrid");
  const review = page.getByRole("dialog", { name: "Is this right?" });
  await expect(review).toContainText("Coach to the hotel, ticket [hidden]");
  await expect(board).not.toContainText(PRIVATE);
});

test("ticket numbers in a new item are kept for the uploader only", async ({ page, request }) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await addText(
    page,
    "transport: Coach to the hotel | start=+1 10:30 | zone=Europe/Madrid | ref=B00000001 | summary=Ticket numbers are B00000001, B00000002 and B00000003. | Voucher=PR000001 | Bus stop=20512",
  );
  const review = page.getByRole("dialog", { name: "Is this right?" });
  await expect(review).toContainText("PR000001");
  await review.getByRole("button", { name: "Add to trip" }).click();
  await expect(review).toBeHidden();

  const html = await (await request.get(`/trip/${slug}`)).text();
  expect(html).toContain("Coach to the hotel");
  expect(html).toContain("20512");
  expect(html).not.toMatch(PRIVATE);
  await expect(page.locator("body")).not.toContainText(PRIVATE);
});

/** As an item was saved before ticket numbers were taken out of its text. */
async function storeCoach(slug: string) {
  const client = new Client({ connectionString: e2eEnv().DATABASE_URL });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      `insert into trip_items
         (trip_id, category, kind, title, summary, reference, details, starts_local, time_zone, status, extraction_path)
       select id, 'transport', 'coach', $2, $3, 'B00000001', $4, '2099-06-11T10:30', 'Europe/Madrid', 'confirmed', 'ai'
       from trips where slug = $1`,
      [
        slug,
        "Coach to the hotel, ticket B00000002",
        "Ticket numbers are [hidden], B00000002 and B00000003.",
        JSON.stringify([
          { label: "Voucher", value: "PR000001" },
          { label: "Bus stop", value: "20512" },
        ]),
      ],
    );
    expect(rowCount).toBe(1);
  } finally {
    await client.end();
  }
}
