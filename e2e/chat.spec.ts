import { expect, test, type Page } from "@playwright/test";

import { NEXT_CHECK } from "./email";
import { add, addText, createTrip, openForm, openTrip, query } from "./trip";

test.slow();

const SKIING = "We will be ski/snowboarding from 31st Dec - 4th Jan";
const DINNER = "food: Dinner at Casa Falsa | start=+1 20:30 | ref=HIDE1234 | code=7714";

const chatOf = (page: Page) => page.getByRole("dialog", { name: "Ask about the trip" });
const boardItem = (page: Page, title: string) =>
  page.locator("[data-live]").filter({ hasText: title });
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

async function openChat(page: Page) {
  await page.getByRole("button", { name: "Ask about the trip" }).click();
  await expect(chatOf(page)).toBeVisible();
  return chatOf(page);
}

async function say(page: Page, message: string) {
  const chat = chatOf(page);
  await chat.getByLabel("Your message").fill(message);
  await chat.getByLabel("Your message").press("Enter");
  await expect(chat.getByRole("log")).toContainText(message.split("\n")[0]);
  await expect(chat.getByText("Thinking…")).toHaveCount(0);
}

/** On a phone the chat covers the board. */
async function toBoard(page: Page) {
  if (isPhone(page)) await chatOf(page).getByRole("button", { name: "Close" }).click();
}

const itemsOf = (slug: string) =>
  query(
    `select i.title, i.category, i.starts_local, i.ends_local, i.source_chat_id, tr.name as added_by
       from trip_items i join trips t on t.id = i.trip_id left join travellers tr on tr.id = i.added_by
      where t.slug = $1 and i.deleted_at is null order by i.created_at`,
    [slug],
  );

test("add skiing in your own words, see it on the board, and undo", async ({ page, request }) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  const chat = await openChat(page);
  await say(page, SKIING);
  const added = chat.getByRole("region", { name: "Added: Skiing and snowboarding" });
  await expect(added).toContainText(/Thu 31 Dec.* to Mon 4 Jan/);
  const [stored] = await itemsOf(slug);
  expect(stored).toMatchObject({ category: "activity", added_by: "Sam" });
  expect(stored.source_chat_id).not.toBeNull();

  await toBoard(page);
  await expect(boardItem(page, "Skiing and snowboarding").first()).toBeVisible(NEXT_CHECK);
  await expect(page.getByText(/1 chat call\b/)).toBeVisible(NEXT_CHECK);

  // It's still there after a reload, and can still be undone.
  await page.reload();
  if (isPhone(page)) await openChat(page);
  await added.getByRole("button", { name: "Undo adding Skiing and snowboarding" }).click();
  await expect(added.getByText("Taken off again.")).toBeFocused();
  await toBoard(page);
  await expect(boardItem(page, "Skiing and snowboarding")).toHaveCount(0, NEXT_CHECK);
  expect(await itemsOf(slug)).toEqual([]);
});

test("ask a question, and see the plan it's about", async ({ page, request }) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, DINNER);
  const chat = await openChat(page);
  await say(page, "When is Dinner at Casa Falsa?");
  await expect(chat.getByText(/The fake Claude has read 1 plans/)).toBeVisible();
  await expect(chat.getByRole("list", { name: "From the trip" })).toContainText("20:30");
  await expect(chat).not.toContainText(/HIDE1234|7714/);
  // Nothing they wrote is on our side.
  const [{ found }] = await query(
    `select count(*)::int as found from ai_calls a join trips t on t.id = a.trip_id
      where t.slug = $1 and a::text like '%When is%'`,
    [slug],
  );
  expect(found).toBe(0);
});

test("an edit waits for a tap, and keeps the hidden values", async ({ page, request }) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, DINNER);
  const chat = await openChat(page);
  await say(page, "edit: Dinner at Casa Falsa | start=+1 21:15");
  const card = chat.getByRole("region", { name: "Change Dinner at Casa Falsa?" });
  await expect(card.locator("s")).toContainText("20:30");
  await expect(card.locator("strong")).toContainText("21:15");
  const startsAt = async () => String((await itemsOf(slug))[0].starts_local);
  expect(await startsAt()).toContain("20:30");

  await card.getByRole("button", { name: "Change it" }).click();
  await expect(card.getByText("Changed.")).toBeFocused();
  expect(await startsAt()).toContain("21:15");
  const [hidden] = await query(
    `select i.reference, i.private_details->0->>'value' as code
       from trip_items i join trips t on t.id = i.trip_id where t.slug = $1`,
    [slug],
  );
  expect(hidden).toEqual({ reference: "HIDE1234", code: "7714" });

  // One that's turned down changes nothing.
  await say(page, "edit: Dinner at Casa Falsa | title=Supper");
  await card.last().getByRole("button", { name: "Leave it" }).click();
  await expect(card.last()).toContainText("Left as it is.");
  expect((await itemsOf(slug))[0].title).toBe("Dinner at Casa Falsa");
});

test("a removal waits for a tap, and can be undone", async ({ page, request }) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, DINNER);
  const chat = await openChat(page);
  await say(page, "remove: Dinner at Casa Falsa");
  const card = chat.getByRole("region", { name: "Remove Dinner at Casa Falsa?" });
  await expect(card.getByRole("button", { name: "Keep it" })).toBeVisible();
  expect(await itemsOf(slug)).toHaveLength(1);
  await card.getByRole("button", { name: "Remove it" }).click();
  await expect(card).toContainText("Removed.");
  expect(await itemsOf(slug)).toHaveLength(0);
  await card.getByRole("button", { name: "Undo removing Dinner at Casa Falsa" }).click();
  await expect(card).toContainText("Put back on the trip.");
  expect(await itemsOf(slug)).toHaveLength(1);
});

test("something like a plan that's there is added only if they say so, with no warning after", async ({
  page,
  request,
}) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, "food: Dinner at Casa Falsa | start=+1 20:30");
  const chat = await openChat(page);
  await say(page, "food: Dinner at Casa Falsa | start=+1 20:30");
  const card = chat.getByRole("region", { name: "Add Dinner at Casa Falsa as well?" });
  await expect(card).toContainText("Is this the same as what you have already?");
  expect(await itemsOf(slug)).toHaveLength(1);
  await card.getByRole("button", { name: "Add it as well" }).click();
  await expect(card).toContainText("Added to the trip.");
  expect(await itemsOf(slug)).toHaveLength(2);
  await page.reload();
  if (!isPhone(page)) await chatOf(page).getByRole("button", { name: "Close" }).click();
  await expect(boardItem(page, "Dinner at Casa Falsa").first()).toBeVisible();
  await expect(page.getByText("Check this", { exact: true })).toHaveCount(0);
});

test("an upload added anyway isn't marked to check either", async ({ page, request }) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, "food: Dinner at Casa Falsa | start=+1 20:30");
  await addText(page, "food: Dinner at Casa Falsa | start=+1 20:30");
  const review = page.getByRole("dialog", { name: "Is this right?" });
  await review.getByRole("radio", { name: /^It's different/ }).click();
  await review.getByRole("button", { name: "Add to trip" }).click();
  await expect.poll(async () => (await itemsOf(slug)).length).toBe(2);
  await page.reload();
  await expect(boardItem(page, "Dinner at Casa Falsa").first()).toBeVisible();
  await expect(page.getByText("Check this", { exact: true })).toHaveCount(0);
});

test("someone just looking can ask, and says who they are to change something", async ({
  page,
  request,
}) => {
  const slug = await createTrip(request);
  await page.goto(`/trip/${slug}`);
  const who = page.getByRole("dialog", { name: "Who are you?" });
  await who.getByRole("button", { name: /just looking/i }).click();
  const chat = await openChat(page);
  await say(page, "Where are we staying?");
  await expect(chat).toContainText("I can't see that on the trip.");
  await say(page, SKIING);
  await expect(chat).toContainText("only someone on the trip can change it");
  expect(await itemsOf(slug)).toEqual([]);

  await chat.getByRole("button", { name: "Say who you are" }).click();
  await who.getByRole("button", { name: "Sam", exact: true }).click();
  await expect(chat.getByRole("region", { name: /^Added: Skiing/ })).toBeVisible();
  expect(await itemsOf(slug)).toMatchObject([{ added_by: "Sam" }]);
});

test("an answer that got lost can be asked for again, without adding twice", async ({
  page,
  request,
}) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  const chat = await openChat(page);
  // It reaches the server, but the answer never comes back.
  await page.route(
    "**/chat",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await say(page, SKIING);
  await expect(chat).toContainText("That didn't get through.");
  expect(await itemsOf(slug)).toHaveLength(1);
  await chat.getByRole("button", { name: "Try again" }).click();
  await expect(chat.getByRole("region", { name: /^Added: Skiing/ })).toBeVisible();
  expect(await itemsOf(slug)).toHaveLength(1);

  await say(page, "[fake:error]");
  await expect(chat).toContainText("Something went wrong on our side.");
});

test("the daily limit stops the chat, and says what still works", async ({ page, request }) => {
  const slug = await createTrip(request);
  await query(
    `insert into ai_calls (trip_id, purpose, model, input_tokens, output_tokens)
     select id, 'chat', 'fake', 1, 1 from trips, generate_series(1, 100) where slug = $1`,
    [slug],
  );
  await openTrip(page, slug);
  const chat = await openChat(page);
  await say(page, SKIING);
  await expect(chat).toContainText("This trip has used its 100 chat answers");
  expect(await itemsOf(slug)).toEqual([]);
});

test("the keyboard: focus goes in, comes back, and new lines don't send", async ({
  page,
  request,
}) => {
  test.skip(isPhone(page), "A phone has no keyboard to speak of");
  await openTrip(page, await createTrip(request));
  const button = page.getByRole("button", { name: "Ask about the trip" });
  await button.focus();
  await page.keyboard.press("Enter");
  const box = chatOf(page).getByLabel("Your message");
  await expect(box).toBeFocused();
  await box.pressSequentially("one");
  await page.keyboard.press("Shift+Enter");
  await box.pressSequentially("two");
  await expect(box).toHaveValue("one\ntwo");
  // The board can be used beside it, and what's typed stays.
  await page.getByRole("button", { name: "Add something" }).click();
  await page.getByRole("dialog", { name: "Add something" }).press("Escape");
  await expect(chatOf(page)).toBeVisible();
  await box.press("Escape");
  await expect(chatOf(page)).toBeHidden();
  await expect(button).toBeFocused();
  await button.click();
  await expect(box).toHaveValue("one\ntwo");
});

test("the button stays clear of the bar with Undo", async ({ page, request }) => {
  const slug = await createTrip(request);
  await openTrip(page, slug);
  await add(page, DINNER);
  const button = page.getByRole("button", { name: "Ask about the trip" });
  const form = await openForm(page, "Dinner at Casa Falsa");
  await form.getByRole("button", { name: "Delete" }).click();
  const undo = page.getByRole("button", { name: "Undo deleting Dinner at Casa Falsa" });
  await expect(undo).toBeVisible();
  await expect
    .poll(async () => {
      const [a, b] = [(await button.boundingBox())!, (await undo.boundingBox())!];
      return a.y + a.height <= b.y || a.x >= b.x + b.width;
    })
    .toBe(true);
  await undo.click();
});
