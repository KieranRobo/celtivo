import { expect, test, type Locator, type Page } from "@playwright/test";

import { addressOn, emailSaying, forward, NEXT_CHECK, reread } from "./email";
import { add, addText, createTrip, openForm, openTrip, query } from "./trip";

// Most of these wait for another page's next look at the trip.
test.slow();

const flight = (number: string, times: [string, string], people: string) =>
  `flight: ${number} | with=Fake Air | from=LGW | to=BCN | start=+3 ${times[0]} | end=+3 ${times[1]} | zone=Europe/London | endzone=Europe/Madrid${people && ` | people=${people}`}`;
const EARLY = flight("FK100", ["10:00", "13:10"], "EXAMPLE/SAM MR, EXAMPLE/ALEX MR");
const LATE = flight("FK200", ["10:55", "14:05"], "EXAMPLE/JAMES MR");
const COACH =
  "transport: Coach | kind=coach | start=+3 14:45 | end=+3 19:15 | zone=Europe/Madrid | people=Sam Example, Alex Example, James Example";
const DINNER = "food: Dinner | start=+3 21:00 | zone=Europe/Madrid";

const sheetOn = (page: Page) => page.getByRole("dialog", { name: "Who's on this?" });
const tick = (sheet: Locator, name: string | RegExp) =>
  sheet.getByRole("group", { name: "Who's on this?" }).getByRole("button", { name });
const cardOf = (page: Page, title: string) =>
  page
    .locator("[data-live]")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) })
    .first();

test("asks who James is once, and gives each person their own board", async ({
  page,
  request,
  browser,
}) => {
  const slug = await createTrip(request, ["Sam", "Jimmy"]);
  await openTrip(page, slug, "Sam");
  for (const plan of [EARLY, LATE, COACH]) await add(page, plan);

  const lead = page.getByRole("region", { name: "Up next" });
  await expect(lead).toContainText("FK100");
  await expect(lead.getByRole("button", { name: /^You and Alex/ })).toBeVisible();

  // Whose the later flight is can't be told, so it's shown in full until someone says.
  await page.getByRole("button", { name: "Who's this for? LGW to BCN" }).click();
  const sheet = sheetOn(page);
  const james = sheet.getByRole("region", { name: "Who's James Example?" });
  await james.getByRole("button", { name: "Jimmy" }).click();
  await expect(tick(sheet, "Jimmy")).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText("LGW to BCN is for Jimmy.")).toBeVisible();

  // Now it's a row led by whose it is, and the gap is Sam's.
  const row = page.locator("summary").filter({ hasText: "Jimmy" });
  await expect(row).toContainText("LGW to BCN, 10:55, lands 14:05");
  await expect(page.getByText("1 h 35 min until the coach")).toBeVisible();
  await page.getByRole("radio", { name: "Just mine" }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole("radio", { name: "Whole group" }).click();
  await expect(row).toBeVisible();

  const jimmys = await (await browser.newContext()).newPage();
  await openTrip(jimmys, slug, "Jimmy");
  const theirs = jimmys.getByRole("region", { name: "Up next" });
  await expect(theirs).toContainText("FK200");
  await expect(theirs.getByRole("button", { name: /^Just you/ })).toBeVisible();
  await expect(jimmys.getByText("40 min until the coach")).toBeVisible();
  // The next time, the server knows whose board to draw.
  const html = await (await jimmys.request.get(`/trip/${slug}`)).text();
  expect(html).toContain("Just you");

  // Another booking that names James needs no asking.
  await add(page, flight("FK300", ["07:00", "10:10"], "EXAMPLE/JAMES MR"));
  await expect(theirs).toContainText("FK300", NEXT_CHECK);
  await expect(theirs.getByRole("button", { name: /^Just you/ })).toBeVisible();
});

test("a change reaches an open page, can be undone, and never overwrites a newer one", async ({
  page,
  request,
  browser,
}) => {
  const slug = await createTrip(request, ["Sam", "Jimmy"]);
  await openTrip(page, slug, "Sam");
  await add(page, DINNER);
  const other = await (await browser.newContext()).newPage();
  await openTrip(other, slug, "Alex");

  const whoFor = (on: Page, title = "Dinner") =>
    cardOf(on, title).getByRole("button", { name: /Who's this for|Change who's on/ });
  await whoFor(other).click();
  await whoFor(page).click();
  await tick(sheetOn(page), /^Sam/).click();
  await sheetOn(page).getByRole("button", { name: "Done" }).click();
  await expect(whoFor(page)).toContainText("Just you");

  // Alex had it open since before that.
  await tick(sheetOn(other), /^Everyone/).click();
  await sheetOn(other).getByRole("button", { name: "Done" }).click();
  await expect(sheetOn(other).getByRole("alert")).toContainText("Someone else has just changed");
  await expect(tick(sheetOn(other), /^Sam/)).toHaveAttribute("aria-pressed", "true");
  await sheetOn(other).getByRole("button", { name: "Cancel" }).click();
  await expect(other.locator("summary").filter({ hasText: "Sam" })).toBeVisible(NEXT_CHECK);

  await page.getByRole("button", { name: "Undo who's on Dinner" }).click();
  await expect(whoFor(page)).toContainText("Who's this for?");
  await expect(whoFor(other)).toContainText("Who's this for?", NEXT_CHECK);
});

test("one card for a flight booked separately, with both bookings inside", async ({
  page,
  request,
}) => {
  const slug = await createTrip(request, ["Sam", "Jimmy", "Priya"]);
  await openTrip(page, slug, "Sam");
  await add(page, `${EARLY} | ref=ONEREF1`);
  await addText(page, `${flight("FK100", ["10:00", "13:10"], "EXAMPLE/PRIYA MS")} | ref=TWOREF2`);
  const review = page.getByRole("dialog", { name: "Is this right?" });
  await expect(review.getByRole("group", { name: "Who's it for?" })).toContainText("Priya");
  const different = review.getByRole("radio", { name: /It's different/ });
  if (await different.isVisible()) await different.click();
  await review.getByRole("button", { name: "Add to trip" }).click();
  await expect(review).toBeHidden();

  const lead = page.getByRole("region", { name: "Up next" });
  const who = lead.getByRole("button", { name: /Change who's on/ });
  await expect(who).toContainText("You, Alex and Priya");
  await expect(lead).toContainText("Also booked separately for Priya Example");
  await expect(page.getByRole("heading", { name: "LGW to BCN" })).toHaveCount(1);

  // Off comes Alex, on goes Jimmy: only the first booking changes.
  await who.click();
  await tick(sheetOn(page), "Alex").click();
  await tick(sheetOn(page), "Jimmy").click();
  await sheetOn(page).getByRole("button", { name: "Done" }).click();
  await expect(who).toContainText("You, Jimmy and Priya");
  const stored = await query(
    `select jsonb_array_length(w.choice) as people from trip_item_who w
       join trips t on t.id = w.trip_id where t.slug = $1`,
    [slug],
  );
  expect(stored).toEqual([{ people: 2 }]);
});

test("asks who an upload is for, and the form can change it", async ({ page, request }) => {
  const slug = await createTrip(request, ["Sam", "Jimmy"]);
  await openTrip(page, slug, "Sam");
  await addText(page, DINNER);
  const review = page.getByRole("dialog", { name: "Is this right?" });
  const picker = review.getByRole("group", { name: "Who's it for?" });
  await expect(picker).toContainText("The booking doesn't name anyone.");
  await picker.getByRole("button", { name: "Choose" }).click();
  await picker.getByRole("button", { name: "You" }).click();
  await picker.getByRole("button", { name: "Jimmy" }).click();
  await review.getByRole("button", { name: "Add to trip" }).click();
  const card = cardOf(page, "Dinner");
  await expect(card.getByRole("button", { name: /^You and Jimmy/ })).toBeVisible();

  const form = await openForm(page, "Dinner");
  await form.getByRole("button", { name: "Everyone" }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(card.getByRole("button", { name: /^Everyone/ })).toBeVisible();
  // Saying who it's for isn't an edit of the booking.
  const [item] = await query(
    "select i.version, i.read_as from trip_items i join trips t on t.id = i.trip_id where t.slug = $1",
    [slug],
  );
  expect(item).toEqual({ version: 0, read_as: null });
});

test("reading an email again keeps what someone chose", async ({ page, request }, info) => {
  const slug = await createTrip(request, ["Sam", "Jimmy"]);
  await openTrip(page, slug, "Sam");
  await forward(await emailSaying(EARLY, info.outputPath("flight.eml")), await addressOn(page));
  const who = page
    .getByRole("region", { name: "Up next" })
    .getByRole("button", { name: /Change who's on/ });
  await expect(who).toContainText("You and Alex", NEXT_CHECK);
  await who.click();
  await tick(sheetOn(page), "Alex").click();
  await tick(sheetOn(page), "Jimmy").click();
  await sheetOn(page).getByRole("button", { name: "Done" }).click();
  await expect(who).toContainText("You and Jimmy");

  await reread(slug);
  await page.reload();
  await expect(who).toContainText("You and Jimmy");
});

test("someone taken off the trip comes off their plans", async ({ page, request }) => {
  const slug = await createTrip(request, ["Sam", "Jimmy", "Priya"]);
  await openTrip(page, slug, "Sam");
  await add(page, EARLY);
  const who = page
    .getByRole("region", { name: "Up next" })
    .getByRole("button", { name: /Who's this for|Change who's on/ });
  await expect(who).toContainText("You and Alex");
  const list = page.getByRole("region", { name: /^Who's going/ });
  await list.getByRole("button", { name: "Edit" }).click();
  await list.getByRole("button", { name: "Remove Alex" }).click();
  await list.getByRole("button", { name: "Yes, remove" }).click();
  await expect(who).toContainText("Just you", NEXT_CHECK);
});

test("someone just looking sees everything in full, and changes nothing", async ({
  page,
  request,
  browser,
}) => {
  const slug = await createTrip(request, ["Sam", "Jimmy"]);
  await openTrip(page, slug, "Sam");
  await add(page, EARLY);

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/trip/${slug}`);
  await visitor.getByRole("button", { name: "Just looking" }).click();
  const lead = visitor.getByRole("region", { name: "Up next" });
  await expect(lead).toContainText("Alex and Sam");
  await expect(lead.getByRole("button", { name: /who/i })).toHaveCount(0);
  await expect(visitor.getByRole("radio", { name: "Just mine" })).toHaveCount(0);

  const change = { bookings: [{ id: "x", version: 0 }], on: "everyone", names: [] };
  const send = (travellerId: string) =>
    request.post(`/api/trips/${slug}/who`, { data: { travellerId, ...change } });
  expect((await send("nobody")).status()).toBe(403);
  const [alex] = await query(
    "select m.id from travellers m join trips t on t.id = m.trip_id where t.slug = $1 and m.name = 'Alex'",
    [slug],
  );
  expect((await send(String(alex.id))).status()).toBe(404);
});

test("a plan told to the chat is for whoever they said", async ({ page, request }) => {
  const slug = await createTrip(request, ["Sam", "Jimmy"]);
  await openTrip(page, slug, "Sam");
  await page.getByRole("button", { name: "Ask about the trip" }).click();
  const chat = page.getByRole("dialog", { name: "Ask about the trip" });
  const say = async (message: string) => {
    await chat.getByLabel("Your message").fill(message);
    await chat.getByLabel("Your message").press("Enter");
    await expect(chat.getByRole("log")).toContainText(message);
    await expect(chat.getByText("Thinking…")).toHaveCount(0);
  };
  const added = (title: string) => chat.getByRole("region", { name: `Added: ${title}` });

  await say("We will be ski/snowboarding from 31st Dec - 4th Jan");
  await expect(added("Skiing and snowboarding")).toContainText("Everyone");
  // The fake Claude gives the names on the line, as the real one does for "I" and for others.
  await say("activity: Massage | start=+1 11:00 | people=Sam");
  await expect(added("Massage")).toContainText("Just you");
  await say("activity: Museum | start=+2 11:00 | people=Alex, Jimmy");
  await expect(added("Museum")).toContainText("Alex and Jimmy");
  await say("food: Lunch | start=+3 13:00");
  await expect(added("Lunch")).toBeVisible();
  // Something like what's there is asked about first, and still knows who it was for.
  await say("food: Lunch | start=+3 13:00 | people=Alex");
  const again = chat.getByRole("region", { name: "Add Lunch as well?" });
  await again.getByRole("button", { name: "Add it as well" }).click();
  await expect(again).toContainText("Added to the trip.");

  const choices = () =>
    query(
      `select i.title, case when jsonb_typeof(w.choice) = 'array' then
                (select string_agg(m.name, ', ' order by m.name) from travellers m where w.choice ? m.id::text)
              else w.choice #>> '{}' end as who
         from trip_items i join trips t on t.id = i.trip_id left join trip_item_who w on w.item_id = i.id
        where t.slug = $1 order by i.created_at`,
      [slug],
    );
  expect(await choices()).toEqual([
    { title: "Skiing and snowboarding", who: "everyone" },
    { title: "Massage", who: "Sam" },
    { title: "Museum", who: "Alex, Jimmy" },
    { title: "Lunch", who: null },
    { title: "Lunch", who: "Alex" },
  ]);

  await say("edit: Massage | people=Alex");
  const card = chat.getByRole("region", { name: "Change Massage?" });
  await expect(card.locator("s")).toHaveText("Just you");
  await expect(card.locator("strong")).toHaveText("Alex");
  await card.getByRole("button", { name: "Change it" }).click();
  await expect(card).toContainText("Changed.");
  expect((await choices())[1]).toEqual({ title: "Massage", who: "Alex" });
});
