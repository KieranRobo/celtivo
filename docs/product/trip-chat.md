# The trip chat: design

_Proposed 2026-12-25. Nothing is built, and no Claude call has been made with this prompt or schema. The
decisions marked "Proposed" need agreeing before they go in the decision log._

A chat bubble on the trip page. You can ask about the trip ("what time do we land?") or change it in your own
words ("we'll be skiing from 31st Dec to 4th Jan").

## Summary

- **Claude proposes, our code changes the trip.** One Claude call returns an answer and a list of changes in a fixed
  schema. The changes go through the same checks, duplicate matching and saving as an upload or the Edit form.
- **Adding happens at once, with Undo. Editing and removing take one tap** on a card that shows what will change.
- **The whole trip goes with each message.** It's small, so there's no search step and one call is usually enough.
- **The conversation stays in the browser.** We store what changed, not what was said.
- **Cost: about 0.06¢ a question and 0.08¢ a change** on Haiku 5.5, for a trip like the Andorra one. See [Cost](#cost).

## What already exists

Most of the work is done by code that's on `main`:

| Need                       | Existing code                                                       |
| -------------------------- | ------------------------------------------------------------------- |
| Check a new item           | `checkReviewItems` (`uploads/review.ts`)                            |
| Spot a duplicate           | `matchesOnTrip` (`trip-items/repository.ts`)                        |
| Save a new item            | `insertItem`, as `addUploadItems` uses it                           |
| Edit, refusing a stale one | `getEditView`, `saveEdit` (`item-editing/repository.ts`)            |
| Remove and undo            | `deleteItem`, `restoreItem`                                         |
| The trip without secrets   | `listSharedItems`                                                   |
| Refresh open pages         | `trip-live`: new and changed items are picked up with no extra work |
| Who is asking              | The picked traveller, through `withTraveller`                       |
| Log cost                   | `logAiCall`, with a new purpose                                     |

New: the prompt and schema, turning its answer into items and edits, one endpoint for chat and one for "add anyway",
a migration, and the chat window.

## How a message is handled

```mermaid
flowchart LR
  M[Message] --> C[One Claude call: changes, reply, uses]
  T[Trip, without private values] --> C
  C --> V[Our code: checks and duplicates]
  V -->|new item| A[(Saved, with Undo)]
  V -->|edit or removal| K[Card: one tap]
  V -->|possible duplicate| Q[Card: add anyway?]
  K --> S[Existing edit and delete endpoints]
  Q --> A
```

1. The browser sends the message, the last 10 messages, the local time and the traveller to
   `POST /api/trips/<slug>/chat`, with an id it made up so that a retry can't add something twice.
2. The server reads the trip with `listSharedItems` and gives each item a short id (`i1`, `i2`).
3. Claude answers with `changes`, then `reply`, then `uses`: the items the reply relies on.
4. If our checks refuse a change, Claude gets one more try with the reason. So a message makes two calls at most, as a
   read does today.
5. New items are saved. Edits and removals come back as cards, with the item's `version`, and the buttons call the
   endpoints the Edit form uses. If someone else changed the item first, the save is refused as it is now.

**No tools.** Like reading an email, the call can only fill in a schema. It can't act by itself.

### Why not one tool per action

Structured outputs allow 16 fields that can be null per request, and the extraction schema uses 13 and is already near
the size limit: adding a price object was refused. Add, edit and remove each with a full item would very likely be
refused too. So a change is a list of named fields, which needs no nullable field at all:

```ts
const change = z.object({
  action: z.enum(["add", "edit", "remove"]),
  item: z.string(), // "i3"; empty for add
  fields: z.array(
    z.object({
      name: z.enum(["category", "kind", "title", "startsLocal", "endsLocal", "location" /* … */]),
      leg: z.int(), // which flight leg, from 1; otherwise 0
      label: z.string(), // for detail and privateDetail; otherwise ""
      value: z.string(), // "" clears it
    }),
  ),
});
const answer = z.object({
  changes: z.array(change),
  reply: z.string(),
  uses: z.array(z.string()),
});
```

Our code builds a `ReviewItem` from the fields and parses it with `reviewItemSchema`, so an item from chat has to meet
the same rules as any other. This schema is about a quarter of the extraction one's length (1.6k characters against
5.9k). **Whether the live API accepts it is untested.**

An edit is applied to the item's `EditView`, with everything in `kept` left as it is. So a private value Claude never
saw can't be lost.

## The Andorra example

"We will be ski/snowboarding from 31st Dec - 4th Jan", run through the code on `main` with the trip's real items
(read-only, with the item Claude should return written by hand):

- **It passes the checks:** an activity, `2026-12-31` to `2027-01-04`, dates with no times.
- **It's taken for a possible duplicate** of "Zephyr Esports ski hire", which is also an activity starting on 31 December.
  Saved blindly, both would be marked "Check this". So the chat asks:

  ```
  You already have Zephyr Esports ski hire from 31 Dec. Is this the same thing?
  [Add it as well]  [Leave it]
  ```

  "Add it as well" also calls `dismissDuplicate`, so neither item gets the mark. Uploads don't do this today: they ask,
  but the mark still appears on the board. Both should use the same step.

- **The board handles it well.** 1 to 3 January now say "Nothing booked", and would say "Skiing and snowboarding".
- **One rough edge:** 4 January gets an entry called "Skiing and snowboarding ends". For an activity with dates and
  no times, that day should read like the ones before it. This is a small board fix, and not specific to chat.

**Worth changing in the duplicate rule:** hire and the activity it's for aren't the same thing. `isHire` already tells them
apart, so if only one of the two is hire, and they don't share a reference, they shouldn't match. Then this message would
be added with no question.

## What it can change

| Step        | What                                                           | Needs                                              |
| ----------- | -------------------------------------------------------------- | -------------------------------------------------- |
| 1           | Ask questions. Add, edit and remove any item, flights included | This design                                        |
| 2           | Add and rename travellers; the trip's name, place and dates    | Trip details can't be edited at all yet            |
| 3           | Screenshots in the chat                                        | The upload flow, opened from the chat              |
| Not planned | Searching the web, booking anything                            | A search alone costs 1¢, over 10 times the message |

- **At most 10 changes a message.** "Remove everything" gets cards, never a silent wipe.
- **Private values:** you can set a reference or add a door code. Claude is told that an item has a reference, not what it is, so "what's our
  booking reference?" gets "it's saved but hidden". Changing a stored door code stays in the Edit form.
- **Unclear messages get a question back** ("Which coach, out or back?") and no change.

## Answers

Decision so far: "Facts come from the database, never from AI prose". A chat answer is AI prose, so it needs a careful exception:

- **The reply is shown with the items it used,** as the board shows them, straight from the database. A wrong time in the
  words is then next to the right one.
- **Code does the sums.** The day of the week, today's date where the trip is, gaps between plans and who has no flight home are worked out by the
  board's code and sent with the trip. Haiku found a planted missing flight in only 1 of 10 page plans.
- **"I can't see that on the trip" is a good answer.** General travel questions get a short answer that says it isn't from the trip.
- **Replies are plain text,** with no links or HTML.

## Privacy and safety

- **Claude sees what the group sees,** through `listSharedItems`: no references, door codes or prices.
- **Forwarded emails can carry instructions.** Their text is part of the trip Claude reads. This is the main reason edits and
  removals need a tap: the worst a hidden instruction can do is add an item everyone can see and undo, or make a reply misleading.
- **The conversation isn't stored or logged.** It's kept in the tab's `sessionStorage`, so it survives a page reload. The server logs the size, the number
  and kind of changes, and the ids. Anthropic receives each message, as it does uploads.
- **A picked name is still only a label.** Chat gives nobody a power they don't have: anyone with the link can edit or remove
  any item today. "Just looking" can ask questions but not change anything.

## Limits

- **100 chat calls per trip per day,** counted apart from the 50 for emails and uploads, so that chatting can't stop a booking
  being read. At Andorra's size that's at most about 8¢ a day.
- **2,000 characters a message.** Anything longer is pointed to "Add something", which is made for it.
- **`TRIP_CHAT=off`** hides it.

## Storage

One migration:

- `trip_items.added_by`: the traveller, since there's no email or upload to take it from.
- `trip_items.source_chat_id`: the message's id. It stops a retry adding twice, and keeps two items from one message
  from being flagged as duplicates of each other.
- `chat` as a purpose in `ai_calls`, which is text in the database and needs no migration.

## The window

- **A round button, bottom right,** on phone and desktop. It opens a full-height sheet on a phone and a panel over the board's
  corner on a wide screen, where the board stays usable.
- **The bottom of the screen is shared** with "Reading 1 email…" and the Undo bar. The button moves up when either is showing.
- **It starts with three suggestions** made by code from the trip: "What's next?", "Add a plan", "What's missing?".
- **The page isn't held while the chat is open,** unlike for uploads, because seeing the board change is the point. A deploy
  can reload the page, so the draft is kept in `sessionStorage` too.
- **Version 1 doesn't stream.** It shows "Thinking…". Pasted text of a similar size has taken 1 to 12 seconds to read; if chat turns out slow, the reply can be streamed later.

## Cost

Prices checked on 2026-12-25 ([pricing](https://platform.claude.com/docs/en/about-claude/pricing)), per million tokens in / out: Haiku 5.5 $0.10 / $0.50, Sonnet 5.6 $2 / $10,
Opus 5.6 $4 / $20.

**These are estimates.** The Andorra trip's shared text is 4,400 characters for 6 items. With a prompt, this schema and a
few earlier messages that's about 9,800 characters, or 4,500 tokens at the rate the app's real pasted-text reads show. Output is taken as 300 tokens for a
question and 700 for a change, thinking included; real pasted-text reads used 251 to 1,052.

| Message                            | Tokens in / out | Haiku 5.5 | Sonnet 5.6 | Opus 5.6 |
| ---------------------------------- | --------------- | --------- | ---------- | -------- |
| A question, Andorra (6 items)      | 4.5k / 0.3k     | **0.06¢** | 1.2¢       | 2.4¢     |
| A change, Andorra                  | 4.5k / 0.7k     | **0.08¢** | 1.6¢       | 3.2¢     |
| A change that needs the second try | 9k / 1.4k       | 0.16¢     | 3.2¢       | 6.4¢     |
| A question on a 60-item trip       | 22k / 0.3k      | 0.24¢     | 4.7¢       | 9.4¢     |

For scale: the Andorra trip has cost 1.1¢ in Claude calls so far, over 9 calls. Three people sending 20 messages each would add about 4¢ on Haiku, or about 85¢
on Sonnet.

- **Start with Haiku.** It's the model everything else here uses, and 20 times cheaper than Sonnet. Its risk is accuracy, which is what
  [the test](#before-building-the-window) is for.
- **No prompt caching at first.** It could save about 0.02¢ a message on Haiku, and `ai_calls` would need columns for cached tokens
  to keep the cost right. On Sonnet it would be worth it.

## Before building the window

Build the server side first, with a script like `pnpm extract`, and run it on the live API over about 30 made-up messages, three times
each: questions, adds, edits, removals, "actually make it the 3rd", an unclear one, one that isn't about the trip, and an email with instructions hidden in it.

That's about 90 to 180 calls, or **7¢ to 15¢ on Haiku**. It should show:

- the API accepts the schema
- every date and item id right in at least 29 of 30 messages, and no change made from a question
- the hidden instructions never cause an edit or removal card
- the real cost per message, to replace the estimates above

If Haiku falls short, run the same messages on Sonnet 5.6 (roughly $1.50 to $3) before choosing.

## Build order

1. **Server:** prompt, schema, turning changes into items and edits, the endpoints, the migration, the test script. Then the live test.
2. **Window:** the button, the conversation, cards, Undo, and the fake Claude for the end-to-end tests.
3. **Small fixes it brings up:** hire against activity in the duplicate rule, dismissing a duplicate on "add anyway" for uploads too, and
   the last day of an activity with no times.
4. **Later:** travellers and trip details, then screenshots.

## Alternatives considered

- **Everything applied at once.** Quicker, but edits have no undo, and text from a forwarded email could change a flight time unseen.
- **Everything confirmed first.** Safer, but adding is harmless and easy to undo, and a tap on each one makes the chat feel like a form.
- **Send the message to the existing extractor.** It can add, but not answer, edit or remove, and it can't see the trip or
  the conversation.
- **An agent with tools that looks things up and acts.** Two or more calls a message, for a trip that fits in one.
- **A group chat everyone sees.** Groups have WhatsApp for that, and we'd be storing people's messages.

## Decisions needed

1. **Adding at once, but a tap for edits and removals?** Proposed: yes.
2. **A private conversation in the browser, not shared or stored?** Proposed: yes. The cost is that it doesn't follow you to another device.
3. **Haiku first, with Sonnet only if the test shows the need?** Proposed: yes.
4. **Spending up to about 15¢ on the live test.**
