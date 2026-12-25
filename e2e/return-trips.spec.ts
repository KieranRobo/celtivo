import { expect, test, type Page } from "@playwright/test";

import { addressOn, emailSaying, forward, NEXT_CHECK, reread } from "./email";
import { add, addText, createTrip, openForm, openTrip, query } from "./trip";

// Every booking here is invented. Many of these wait for another page's next look at the trip.
test.slow();

const OUT =
  "transport: Falsobus transfer, Barcelona airport to Pas de la Casa | kind=coach | start=+3 14:30 | end=+3 18:30 | zone=Europe/Madrid | ref=FAKE7788";
const BACK =
  "transport: Falsobus coach, Pas de la Casa to Barcelona Airport | kind=coach | start=+9 11:00 | end=+9 15:00 | zone=Europe/Madrid | ref=FAKE7788";
/** The same way as OUT, on another day. */
const MOVED = OUT.replaceAll("+3", "+4").replace("transfer, ", "coach, ");
const DIFFERENT_DATE = "Same booking as another item, but on a different date";

const marks = (page: Page) => page.getByText("Check this", { exact: true });

test("a coach there and back under one reference isn't flagged", async ({ page, request }) => {
  await openTrip(page, await createTrip(request));
  await add(page, OUT);
  await add(page, BACK);
  await expect(page.getByRole("heading", { name: /Pas de la Casa to Barcelona/ })).toBeVisible();
  await expect(marks(page)).toHaveCount(0);
});

test("a coach that was moved is flagged, until anyone says it's right", async ({
  page,
  request,
  browser,
}) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, OUT);
  await add(page, MOVED);
  await expect(marks(page)).toHaveCount(2);
  await expect(page.getByText(DIFFERENT_DATE)).toHaveCount(2);
  const friend = await browser.newContext();
  const friendPage = await friend.newPage();
  await openTrip(friendPage, slug, "Alex");
  await expect(marks(friendPage)).toHaveCount(2);

  await friendPage.getByRole("button", { name: "Looks right: Falsobus transfer" }).press("Enter");
  await expect(friendPage.getByText(/^Marked Falsobus transfer.* as right, and/)).toBeVisible();
  // Another press carries on from the same card.
  const focused = friendPage.locator(":focus");
  await expect(focused).toHaveAccessibleName(/^Edit Falsobus transfer/);
  for (const shown of [friendPage, page]) await expect(marks(shown)).toHaveCount(0, NEXT_CHECK);
  await page.reload();
  await expect(marks(page)).toHaveCount(0);

  // A new title doesn't matter. A new date does.
  let form = await openForm(page, "Falsobus coach, Barcelona airport to Pas de la Casa");
  await form.getByLabel("Title").fill("Falsobus to Pas de la Casa");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Falsobus to Pas de la Casa" })).toBeVisible();
  await expect(marks(page)).toHaveCount(0);
  form = await openForm(page, "Falsobus to Pas de la Casa");
  await form.getByLabel("Starts", { exact: true }).fill("2099-06-11");
  await form.getByLabel("Ends", { exact: true }).fill("2099-06-11");
  await form.getByRole("button", { name: "Save" }).click();
  for (const shown of [page, friendPage]) await expect(marks(shown)).toHaveCount(2, NEXT_CHECK);
  await friend.close();
});

test("a different duplicate still warns, and so does one that doesn't say which way", async ({
  page,
  request,
}) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, OUT);
  await add(page, OUT.replaceAll("+3", "+5").replace(/^[^|]*/, "transport: Coach number two "));
  await expect(marks(page)).toHaveCount(2);
  await page.getByRole("button", { name: /^Looks right: Coach number two/ }).click();
  await expect(marks(page)).toHaveCount(0);

  await add(page, OUT.replaceAll("+3", "+7").replace(/^[^|]*/, "transport: Coach number three "));
  await expect(marks(page)).toHaveCount(3);
  // One tap for each pair. Answering for two of them leaves the third in question.
  await page.getByRole("button", { name: "Looks right: Coach number three" }).click();
  await expect(marks(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Looks right: Coach number three" }).click();
  await expect(marks(page)).toHaveCount(0);
  expect(await pairs(slug)).toHaveLength(3);
});

test("a dismissed pair stays dismissed through deleting and restoring", async ({
  page,
  request,
}) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, OUT);
  await add(page, MOVED);
  await expect(marks(page)).toHaveCount(2);

  // With the other one gone there's nothing to warn about, and it comes back with it.
  const form = await openForm(page, "Falsobus coach, Barcelona airport to Pas de la Casa");
  await form.getByRole("button", { name: "Delete" }).click();
  await expect(marks(page)).toHaveCount(0);
  await page.getByRole("button", { name: /^Undo deleting/ }).click();
  await expect(marks(page)).toHaveCount(2);

  await page.getByRole("button", { name: /^Looks right: Falsobus coach/ }).click();
  await expect(marks(page)).toHaveCount(0);
  const again = await openForm(page, "Falsobus coach, Barcelona airport to Pas de la Casa");
  await again.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: /^Undo deleting/ }).click();
  await expect(page.getByText(/^Put back/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Falsobus coach/ })).toBeVisible();
  await expect(marks(page)).toHaveCount(0);
});

test("reading an email again doesn't bring a dismissed warning back", async ({
  page,
  request,
}, info) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await forward(await emailSaying(MOVED, info.outputPath("moved.eml")), await addressOn(page));
  await expect(page.getByRole("heading", { name: /^Falsobus coach/ })).toBeVisible(NEXT_CHECK);
  await add(page, OUT);
  await expect(marks(page)).toHaveCount(2);
  await page.setViewportSize({ width: info.project.name === "mobile" ? 375 : 1280, height: 800 });
  await page.screenshot({ path: info.outputPath("flagged.png"), fullPage: true });
  await page
    .getByRole("button", { name: /^Looks right/ })
    .first()
    .click();
  await expect(marks(page)).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("accepted.png") });

  await reread(slug);
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Falsobus coach/ })).toBeVisible();
  await expect(marks(page)).toHaveCount(0);
});

test("only someone on the trip can say so, and only as the items are now", async ({ request }) => {
  const slug = await createTrip(request);
  const [a, b] = await storePair(slug);
  const accept = (body: object, on = slug, id = a.id) =>
    request.post(`/api/trips/${on}/items/${id}/accept`, { data: body });
  const travellerId = await travellerOf(slug);
  const good = { travellerId, version: a.version, other: { id: b.id, version: b.version } };

  const other = await createTrip(request);
  const stranger = await travellerOf(other);
  expect((await accept({ ...good, travellerId: "" })).status()).toBe(403);
  expect((await accept({ ...good, travellerId: stranger })).status()).toBe(403);
  // Another trip's link doesn't reach the item, whoever asks.
  expect((await accept({ ...good, travellerId: stranger }, other)).status()).toBe(404);
  expect((await accept({ travellerId })).status()).toBe(400);
  // Someone changed one of the two after this page was loaded.
  expect((await accept({ ...good, other: { ...good.other, version: 9 } })).status()).toBe(409);
  expect((await accept({ ...good, version: 9 })).status()).toBe(409);
  expect(await pairs(slug)).toEqual([]);

  // Two people at once: both are told it's done, and it's done once.
  const both = await Promise.all([
    accept(good),
    accept({ ...good, version: b.version, other: { id: a.id, version: a.version } }, slug, b.id),
  ]);
  expect(both.map((answer) => answer.status())).toEqual([200, 200]);
  const stored = await pairs(slug);
  expect(stored).toHaveLength(1);
  // The reference it was compared on isn't kept in the clear.
  expect(stored[0].basis).toMatch(/^[0-9a-f]{64}$/);

  // An item of another trip as the other half changes nothing.
  const [c] = await storePair(other);
  const wrong = { ...good, other: { id: c.id, version: c.version } };
  expect((await accept(wrong)).status()).toBe(200);
  expect(await pairs(slug)).toHaveLength(1);
  expect(await pairs(other)).toEqual([]);
});

test("what our checks found can be accepted, but not what can't be right", async ({
  page,
  request,
}) => {
  const slug = await createTrip(request);
  const store = (title: string, ends: string, issues: string[]) =>
    query(
      `insert into trip_items
         (trip_id, category, kind, title, starts_local, ends_local, time_zone, reference, issues, extraction_path)
       select id, 'activity', 'tour', $2, '2099-06-11T10:00', $3, 'Europe/Madrid', $4, $5, 'ai'
       from trips where slug = $1 returning id, version`,
      [slug, title, ends, title.toUpperCase(), JSON.stringify(issues)],
    );
  const [blank] = await store("Boat1", "2099-06-11T12:00", ['time zone: can\'t use "BOAT1"']);
  const [backwards] = await store("Kayak1", "2099-06-11T09:00", ["ends before it starts"]);

  await openTrip(page, slug);
  await expect(marks(page)).toHaveCount(2);
  await expect(page.locator("body")).toContainText(
    "Time zone: we couldn't use what the booking says.",
  );
  await expect(page.locator("body")).toContainText("Ends before it starts.");
  await expect(page.getByRole("button", { name: /^Looks right/ })).toHaveCount(1);
  await page.getByRole("button", { name: /^Looks right/ }).click();
  await expect(marks(page)).toHaveCount(1);
  await page.reload();
  await expect(marks(page)).toHaveCount(1);

  // The server refuses it too.
  const answer = await request.post(`/api/trips/${slug}/items/${backwards.id}/accept`, {
    data: { travellerId: await travellerOf(slug), version: 0, other: null },
  });
  expect(answer.status()).toBe(422);
  const stored = await query(
    "select id, issues, version, status, read_as is not null as is_kept from trip_items where id = any($1)",
    [[blank.id, backwards.id]],
  );
  // As if it had been opened and saved, so reading its email again leaves it alone.
  expect(stored).toContainEqual({
    id: blank.id,
    issues: [],
    version: 1,
    status: "confirmed",
    is_kept: true,
  });
  expect(stored).toContainEqual(
    expect.objectContaining({ issues: ["ends before it starts"], version: 0 }),
  );
});

test("someone just looking sees the mark, and no button", async ({ page, request }) => {
  const slug = await createTrip(request);
  await storePair(slug);
  await page.goto(`/trip/${slug}`);
  await page.getByRole("button", { name: "Just looking" }).click();
  await expect(marks(page)).toHaveCount(2);
  await expect(page.getByRole("button", { name: /^Looks right/ })).toHaveCount(0);
});

test("where a coach goes from and to, from adding it to editing it", async ({
  page,
  request,
}, info) => {
  await page.setViewportSize({ width: info.project.name === "mobile" ? 375 : 1280, height: 800 });
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await addText(
    page,
    `${OUT} | where=Barcelona Airport, T1 stop 5 | to=Pas de la Casa, main square`,
  );
  const review = page.getByRole("dialog", { name: "Is this right?" });
  await expect(review.getByText("Barcelona Airport, T1 stop 5", { exact: true })).toBeVisible();
  await expect(review.getByText("Pas de la Casa, main square", { exact: true })).toBeVisible();
  await review.getByRole("button", { name: "Edit" }).click();
  await expect(review.getByLabel(/^From/)).toHaveValue("Barcelona Airport, T1 stop 5");
  await review.getByLabel(/^To/).fill("Pas de la Casa, Plaça Inventada");
  await page.screenshot({ path: info.outputPath("review.png") });
  await review.getByRole("button", { name: "Add to trip" }).click();
  await expect(review).toBeHidden();

  const lead = page.getByRole("region", { name: "Up next" });
  await expect(lead).toContainText(/14:30 Leaves Barcelona Airport\s*T1 stop 5/);
  await expect(lead).toContainText(/18:30 Arrives Pas de la Casa\s*Plaça Inventada/);
  await page.screenshot({ path: info.outputPath("journey.png") });

  const form = await openForm(page, "Falsobus transfer, Barcelona airport to Pas de la Casa");
  await expect(form.getByLabel(/^To/)).toHaveValue("Pas de la Casa, Plaça Inventada");
  // Hire is picked up and taken back, so it has one place.
  await form.getByLabel(/^Kind/).fill("car hire");
  await expect(form.getByLabel(/^To/)).toHaveCount(0);
  await expect(form.getByLabel("Address or meeting point")).toBeVisible();
  await form.getByLabel(/^Kind/).fill("coach");
  // Its own reference, typed where everyone would read it.
  await form.getByLabel(/^To/).fill("Pas de la Casa, ask for FAKE7788");
  await form.getByLabel(/^To/).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("edit.png") });
  await form.getByRole("button", { name: "Save" }).click();
  await expect(lead).toContainText("ask for [hidden]");
  expect(await (await request.get(`/trip/${slug}`)).text()).not.toContain("FAKE7788");
});

test("an older coach with one place looks as it did", async ({ page, request }, info) => {
  const slug = await createTrip(request);
  await storePair(slug, "Barcelona Airport T1 stop 5, to Pas de la Casa");
  await openTrip(page, slug);
  const lead = page.getByRole("region", { name: "Up next" });
  await expect(lead).toContainText(/10:30 Leaves\s*4 h\s*14:30 Arrives/);
  await expect(
    lead.getByText("Barcelona Airport T1 stop 5, to Pas de la Casa", { exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath("older.png"), fullPage: true });
});

/** Two uploads of one coach booking on two dates, as stored before there was a drop-off. */
async function storePair(slug: string, location: string | null = null) {
  const rows = [];
  for (const date of ["2099-06-11", "2099-06-14"]) {
    const [row] = await query(
      `insert into trip_items
         (trip_id, category, kind, title, location, reference, starts_local, ends_local, time_zone, status, extraction_path)
       select id, 'transport', 'coach', 'Falsobus coach', $2, 'FAKE7788', $3, $4, 'Europe/Madrid', 'confirmed', 'ai'
       from trips where slug = $1 returning id, version`,
      [slug, location, `${date}T10:30`, `${date}T14:30`],
    );
    rows.push(row as { id: string; version: number });
  }
  return rows;
}

async function travellerOf(slug: string) {
  const [{ id }] = await query(
    "select v.id from travellers v join trips t on t.id = v.trip_id where t.slug = $1 limit 1",
    [slug],
  );
  return id as string;
}

const pairs = (slug: string) =>
  query(
    "select d.basis from trip_item_dismissals d join trips t on t.id = d.trip_id where t.slug = $1",
    [slug],
  );
