import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

import { addressOn, emailSaying, forward, NEXT_CHECK } from "./email";
import { e2eEnv } from "./settings";
import { addText, createTrip, openTrip } from "./trip";

// Most of these wait for another page's next look at the trip, or for an email to be read.
test.slow();

const DINNER =
  "food: Dinner at Casa Falsa | start=+1 20:30 | zone=Europe/Madrid | where=Plaza Inventada 3 | ref=HIDE1234 | price=84.50 EUR | code=7714 | Table for=4";

test("edit an item, and its hidden values stay hidden and stay put", async ({
  page,
  request,
  browser,
}) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, DINNER);
  const friend = await browser.newContext();
  const friendPage = await friend.newPage();
  await openTrip(friendPage, slug, "Alex");

  // Whatever the browser is sent while the form is used.
  const answers: Promise<string>[] = [];
  friendPage.on("response", (response) => {
    if (response.url().includes("/api/trips/")) answers.push(response.text().catch(() => ""));
  });

  // Anyone on the trip may, not only whoever added it.
  const form = await openForm(friendPage, "Dinner at Casa Falsa");
  await expect(form.getByRole("button", { name: "Change booking reference" })).toBeVisible();
  await expect(form.getByRole("button", { name: "Change price" })).toBeVisible();
  await form.getByLabel("Title").fill("Dinner at Casa Nueva");
  await form.getByLabel("Starts at").fill("21:15");
  await form.getByLabel(/^Summary/).fill("Say HIDE1234 at the door, code 7714.");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await expect(friendPage.getByText(/matches a hidden value/)).toBeVisible();

  for (const shown of [friendPage, page]) {
    const lead = shown.getByRole("region", { name: "Up next" });
    await expect(lead.getByRole("heading")).toHaveText("Dinner at Casa Nueva", NEXT_CHECK);
    await expect(lead).toContainText("21:15");
    await expect(lead).toContainText("Say [hidden] at the door, code [hidden].");
  }
  expect(await friendPage.content()).not.toMatch(/HIDE1234|7714|84\.50/);
  expect((await Promise.all(answers)).join("\n")).not.toMatch(/HIDE1234|7714|84\.5/);

  const [stored] = await query(
    `select reference, private_details->0->>'value' as code, price_minor::int as price,
            starts_at at time zone 'Europe/Madrid' as starts
       from trip_items i join trips t on t.id = i.trip_id where t.slug = $1`,
    [slug],
  );
  expect(stored).toMatchObject({ reference: "HIDE1234", code: "7714", price: 8450 });
  expect((stored.starts as Date).getHours()).toBe(21);
  await friend.close();
});

test("clearing a reference doesn't show it anywhere else", async ({ page, request }) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, DINNER);
  await add(
    page,
    "activity: Walk | start=+3 10:00 | zone=Europe/Madrid | summary=Before dinner HIDE1234",
  );
  const walk = page.locator("[data-live]").filter({ hasText: "Walk" });
  await expect(walk).toContainText("Before dinner [hidden]");

  const form = await openForm(page, "Dinner at Casa Falsa");
  await form.getByRole("button", { name: "Change booking reference" }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await page.reload();
  await expect(walk).toContainText("Before dinner [hidden]");
  expect(await page.content()).not.toContain("HIDE1234");
});

test("edit a flight's legs", async ({ page, request }) => {
  await openTrip(page, await createTrip(request));
  await add(
    page,
    "flight: FK101 | with=Fake Air | from=LGW | to=AGP | start=+2 09:10 | end=+2 12:55 | zone=Europe/London | endzone=Europe/Madrid | ref=FLYREF1",
  );
  const form = await openForm(page, "Fake Air flight");
  const leg = form.getByRole("group", { name: "Flight 1" });
  await leg.getByLabel(/^To/).fill("SVQ");
  await leg.getByLabel("Arrives at").fill("13:20");
  await form.getByRole("button", { name: "Save" }).click();
  const lead = page.getByRole("region", { name: "Up next" });
  await expect(lead.getByRole("heading")).toHaveText("LGW to SVQ");
  await expect(lead).toContainText("13:20 Arrives Seville");
});

test("putting right a flagged item clears its mark", async ({ page, request }, info) => {
  await openTrip(page, await createTrip(request));
  await forward(
    await emailSaying("[fake:check]", info.outputPath("check.eml")),
    await addressOn(page),
  );
  const lead = page.getByRole("region", { name: "Up next" });
  await expect(lead).toContainText("Check this", NEXT_CHECK);

  const form = await openForm(page, "Kayak tour");
  await expect(form).toContainText("Ends before it starts");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("alert")).toContainText("Put this right first");
  await form.getByLabel("Ends at").fill("20:00");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(lead).toContainText("18:00 to 20:00");
  await expect(lead).not.toContainText("Check this");
});

test("a stay's check-in and check-out edit the same item", async ({ page, request }) => {
  await openTrip(page, await createTrip(request));
  await add(page, "stay: Hotel Falso | start=+1 15:00 | end=+4 11:00 | zone=Europe/Madrid");
  const form = await openForm(page, "Hotel Falso", "Check out of Hotel Falso");
  await form.getByLabel("Title").fill("Hotel Nuevo");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Check in to Hotel Nuevo" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Check out of Hotel Nuevo" })).toBeVisible();
});

test("delete an item and undo it, on every open page", async ({ page, request, browser }) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, DINNER);
  const friend = await browser.newContext();
  const friendPage = await friend.newPage();
  await openTrip(friendPage, slug, "Alex");
  const heading = { name: "Dinner at Casa Falsa" };
  await expect(friendPage.getByRole("heading", heading)).toBeVisible();

  const form = await openForm(page, "Dinner at Casa Falsa");
  await form.getByRole("button", { name: "Delete" }).click();
  await expect(form).toBeHidden();
  for (const shown of [page, friendPage]) {
    await expect(shown.getByRole("heading", { name: "Nothing booked yet" })).toBeVisible(
      NEXT_CHECK,
    );
  }

  await page.getByRole("button", { name: "Undo deleting Dinner at Casa Falsa" }).click();
  await expect(page.getByText("Put back Dinner at Casa Falsa.")).toBeVisible();
  for (const shown of [page, friendPage]) {
    await expect(shown.getByRole("heading", heading)).toBeVisible(NEXT_CHECK);
  }
  await friend.close();
});

test("two people editing one item: the second is told, and keeps what they typed", async ({
  page,
  request,
  browser,
}) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, DINNER);
  const friend = await browser.newContext();
  const friendPage = await friend.newPage();
  await openTrip(friendPage, slug, "Alex");

  const mine = await openForm(page, "Dinner at Casa Falsa");
  await mine.getByLabel("Title").fill("Late dinner");
  const theirs = await openForm(friendPage, "Dinner at Casa Falsa");
  await theirs.getByLabel("Address or meeting point").fill("Plaza Nueva 9");
  await theirs.getByRole("button", { name: "Save" }).click();
  await expect(theirs).toBeHidden();

  // Long enough for this page to have looked for changes.
  await page.waitForResponse((response) => response.url().endsWith("/status"), NEXT_CHECK);
  await expect(mine.getByLabel("Title")).toHaveValue("Late dinner");
  await mine.getByRole("button", { name: "Save" }).click();
  await expect(mine.getByRole("alert")).toContainText("Someone else changed this");
  await expect(mine.getByLabel("Address or meeting point")).toHaveValue("Plaza Nueva 9");
  await expect(friendPage.getByRole("heading", { name: "Late dinner" })).toHaveCount(0);
  await mine.getByRole("button", { name: "Save" }).click();

  const lead = page.getByRole("region", { name: "Up next" });
  await expect(lead.getByRole("heading")).toHaveText("Late dinner");
  await expect(lead).toContainText("Plaza Nueva 9");
  await friend.close();
});

test("someone deletes an item while it's being edited", async ({ page, request }) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, DINNER);
  const form = await openForm(page, "Dinner at Casa Falsa");
  await form.getByLabel("Title").fill("Late dinner");
  const { url, travellerId } = await onlyItem(slug);
  expect((await request.delete(url, { data: { travellerId } })).status()).toBe(200);

  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("alert")).toContainText("Someone deleted this");
  await form.getByRole("button", { name: "Put it back" }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Late dinner" })).toBeVisible();
});

test("one trip's link can't reach another trip's item", async ({ page, request }) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, DINNER);
  const { url, id } = await onlyItem(slug);
  const view = await (await request.get(url)).json();

  const other = await createTrip(request);
  const [{ id: travellerId }] = await query(
    "select v.id from travellers v join trips t on t.id = v.trip_id where t.slug = $1",
    [other],
  );
  const wrong = `/api/trips/${other}/items/${id}`;
  const answers = [
    await request.get(wrong),
    await request.patch(wrong, { data: { ...view, travellerId } }),
    await request.delete(wrong, { data: { travellerId } }),
    await request.post(`${wrong}/restore`, { data: { travellerId } }),
  ];
  expect(answers.map((answer) => answer.status())).toEqual([404, 404, 404, 404]);
  // Nor can someone from the other trip change it through its own link.
  expect((await request.delete(url, { data: { travellerId } })).status()).toBe(403);
  expect(await (await request.get(url)).json()).toEqual(view);
});

test("reading an email again keeps edits and doesn't bring back what was deleted", async ({
  page,
  request,
}) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await forward("scripts/fake-claude/samples/booking.eml", await addressOn(page));
  await expect(page.getByRole("heading", { name: "Cooking class" })).toBeVisible(NEXT_CHECK);

  const items = `select i.id, i.title, i.version, i.deleted_at from trip_items i
                   join trips t on t.id = i.trip_id where t.slug = $1 order by i.id`;
  // Nobody has touched them yet, so they're replaced, in the same rows.
  const first = await query(items, [slug]);
  await reread(slug);
  expect(await query(items, [slug])).toEqual(first.map((item) => ({ ...item, version: 1 })));
  await page.reload();

  const form = await openForm(page, "Hostal Ficticio", "Check in to Hostal Ficticio");
  await form.getByLabel("Title").fill("The hostel");
  await form.getByLabel("Starts", { exact: true }).fill("2030-01-04");
  await form.getByLabel("Ends", { exact: true }).fill("2030-01-06");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Check in to The hostel" })).toBeVisible();
  const second = await openForm(page, "Cooking class");
  await second.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Cooking class" })).toHaveCount(0);

  const before = await query(items, [slug]);
  expect(before).toHaveLength(2);
  // Twice, as the second reading goes by what the first one left.
  for (let reading = 0; reading < 2; reading++) {
    await reread(slug);
    expect(await query(items, [slug])).toEqual(before);
  }

  await page.reload();
  await expect(page.getByRole("heading", { name: "Check in to The hostel" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cooking class" })).toHaveCount(0);
});

test("a deleted booking that's sent again is added, and marked", async ({
  page,
  request,
}, info) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  const send = async (name: string) =>
    forward(await emailSaying(DINNER, info.outputPath(`${name}.eml`)), await addressOn(page));
  await send("first");
  const heading = page.getByRole("heading", { name: "Dinner at Casa Falsa" });
  await expect(heading).toBeVisible(NEXT_CHECK);
  const form = await openForm(page, "Dinner at Casa Falsa");
  await form.getByRole("button", { name: "Delete" }).click();
  await expect(heading).toHaveCount(0);

  await send("second");
  await expect(heading).toBeVisible(NEXT_CHECK);
  await expect(page.getByRole("region", { name: "Up next" })).toContainText(
    "Matches something deleted from the trip",
  );
});

test("the form fits a small phone, with everything big enough to tap", async ({
  page,
  request,
}, info) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openTrip(page, await createTrip(request));
  await add(page, DINNER);
  const form = await openForm(page, "Dinner at Casa Falsa");
  await form.getByRole("button", { name: "Change code" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("small-phone.png") });
  await form.getByRole("button", { name: "Change price" }).click();
  await form.getByRole("button", { name: "Change code" }).click();

  const small = await form
    .locator("button, input, select, textarea")
    .evaluateAll((controls) =>
      controls
        .filter((control) => control.getBoundingClientRect().height < 44)
        .map((control) => control.outerHTML.slice(0, 80)),
    );
  expect(small).toEqual([]);
  const overflow = await form
    .locator(".overflow-y-auto")
    .evaluate((scroller) => scroller.scrollWidth > scroller.clientWidth);
  expect(overflow).toBe(false);
});

async function add(page: Page, text: string) {
  await addText(page, text);
  const review = page.getByRole("dialog", { name: "Is this right?" });
  await review.getByRole("button", { name: "Add to trip" }).click();
  await expect(review).toBeHidden();
}

/** Opens an item's form from the board, by its title or by a heading it has there. */
async function openForm(page: Page, title: string, heading?: string) {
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

async function onlyItem(slug: string) {
  const [{ id, traveller }] = await query(
    `select i.id, (select v.id from travellers v where v.trip_id = t.id limit 1) as traveller
       from trip_items i join trips t on t.id = i.trip_id where t.slug = $1`,
    [slug],
  );
  return { id, url: `/api/trips/${slug}/items/${id}`, travellerId: traveller };
}

/** `pnpm inbound:reread`, and waits for the app to have done it. */
async function reread(slug: string) {
  const email = `select e.id, e.status, e.processed_at from inbound_emails e
                   join trips t on t.id = e.trip_id where t.slug = $1`;
  const [before] = await query(email, [slug]);
  await promisify(execFile)("pnpm", ["inbound:reread", String(before.id)], {
    env: { ...process.env, ...e2eEnv() },
  });
  await expect
    .poll(async () => {
      const [now] = await query(email, [slug]);
      return now.status === "extracted" && Number(now.processed_at) > Number(before.processed_at);
    }, NEXT_CHECK)
    .toBe(true);
}

/** Asks the tests' own database, which `e2eEnv` has made sure is on this machine. */
async function query(text: string, values: unknown[]): Promise<Record<string, unknown>[]> {
  const client = new Client({ connectionString: e2eEnv().DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(text, values)).rows;
  } finally {
    await client.end();
  }
}
