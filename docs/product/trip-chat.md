# The trip chat

_Designed, agreed and built 2026-12-25: steps 1 to 3 of the [build order](#build-order). The code is in
`src/features/trip-chat/`. Tested on the live API with an invented trip, not yet with a real one._

A chat bubble on the trip page. You can ask about the trip ("what time do we land?") or change it in your own
words ("we'll be skiing from 31st Dec to 4th Jan").

## Summary

- **Claude proposes, our code changes the trip.** One Claude call returns an answer and a list of changes in a fixed
  schema. The changes go through the same checks, duplicate matching and saving as an upload or the Edit form.
- **Adding happens at once, with Undo. Editing and removing take one tap** on a card that shows what will change.
- **The whole trip goes with each message.** It's small, so there's no search step and one call is usually enough.
- **The conversation stays in the browser.** We store what changed, not what was said.
- **Cost: about 0.06¢ a message** on Haiku 5.5, measured. See [Cost](#cost).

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

New: the prompt and schema, turning its answer into items and edits (`changes.ts`), one endpoint for chat and one for
"add anyway", a migration, and the chat window.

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
3. Claude answers with `changes`, then `reply`, then `uses`: the items the reply relies on. When something changes the
   reply is meant to be empty: code writes "Added to the trip" and the cards, so the words can't claim something that didn't happen.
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
      leg: z.number(), // which flight leg, from 1; otherwise 0. z.int() adds bounds the API refuses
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
5.9k). The live API accepts it.

An edit is applied to the item's `EditView`, with everything in `kept` left as it is. So a private value Claude never
saw can't be lost.

One thing is put right by code: Haiku sometimes wrote "we're skiing" down for the writer alone. If the message says
"we" and never "I" or "me", and the writer is the only name, the names are dropped.

Who a new plan is for is worked out by code too, and so is an edit that changes its people: see
[who's on what](./trip-page.md#from-the-chat). Claude is given who each plan is for as its `people` once that's known, and the
names on the booking until then. That hasn't been tried on real Claude.

## The Andorra example

"We will be ski/snowboarding from 31st Dec - 4th Jan", run through the code on `main` with the trip's real items
(read-only, with the item Claude should return written by hand):

- **It passes the checks:** an activity, `2026-12-31` to `2027-01-04`, dates with no times.
- **It used to be taken for a possible duplicate** of "Zephyr Esports ski hire", also an activity starting on 31 December.
  Hire and the activity it's for aren't the same thing, so now they only match when they share a reference. This message is
  added with no question.
- **It failed the first time it was used for real.** "Ski/Snowboarding from 31st Dec to 4th Jan. Add that activity" was
  answered with "your trip already has the ski hire", so the duplicate rule never ran. The prompt said not to add what the
  trip has, but not that hire and its activity differ. It now does, and says to add when unsure, as the code asks about repeats.
  This wording hasn't been run on the real API yet. The invented trip's hire now has the same dates and says snowboard, as the real one does.
- **A real possible duplicate is asked about,** and nothing is added until someone says:

  ```
  Is this the same as what you have already?
  [Add it as well]  [Leave it]
  ```

  "Add it as well" also dismisses the match, so neither item is marked "Check this". Uploads now do the same.

- **The board handles it well.** 1 to 3 January said "Nothing booked", and now say "Skiing and snowboarding".
- **The last day** was called "Skiing and snowboarding ends". A plan with dates and no times now keeps its name there, with "last
  day" where the time goes.

## What it can change

| Step        | What                                                           | Needs                                              |
| ----------- | -------------------------------------------------------------- | -------------------------------------------------- |
| 1           | Ask questions. Add, edit and remove any item, flights included | Built                                              |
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
  any item today. "Just looking" can ask questions but not change anything: a change gets "Say who you are", then carries on.

## Limits

- **100 chat calls per trip in 24 hours,** counted apart from the 50 for emails and uploads, so that chatting can't stop a booking
  being read. That's about 6¢ a day at most for a trip like the tested one.
- **2,000 characters a message.** Anything longer is pointed to "Add something", which is made for it.
- **`TRIP_CHAT=off`** hides it and turns its endpoints off. `TRIP_CHAT_MODEL` picks another model.

## Storage

One migration, `0009_trip_chat`:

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
- **It doesn't stream.** It shows "Thinking…". Answers took 1 second in the middle and 5 at most, so it isn't needed.
- **Trying again is safe.** A message whose answer got lost is sent under the same id, and what it added isn't added twice.
- **On a phone the keyboard isn't opened** with the chat, as it would cover the suggestions.

## Cost

Prices checked on 2026-12-25 ([pricing](https://platform.claude.com/docs/en/about-claude/pricing)), per million tokens in / out: Haiku 5.5 $0.10 / $0.50, Sonnet 5.6 $2 / $10,
Opus 5.6 $4 / $20.

**Measured on Haiku 5.5:** 0.056¢ a message in the middle, over 93 messages to an invented ski trip, thinking included.
None needed the second try, which would double it. Sonnet 5.6 is 20 times the price per token and Opus 5.6 40 times, so about
1.1¢ and 2.2¢ a message if they used as many tokens. Neither was tried. A longer trip costs more, as all of it goes with each message.

For scale: the Andorra trip had cost 1.1¢ in Claude calls before this, over 9 calls. Three people sending 20 messages each would add
about 3.5¢ on Haiku.

- **Haiku for now.** It's the model everything else here uses, and it did well enough below.
- **No prompt caching.** It could save about 0.02¢ a message on Haiku, and `ai_calls` would need columns for cached tokens
  to keep the cost right. On Sonnet it would be worth it.
- **The trip page's AI cost line** counts chat calls too.

## The live test

2026-12-25, with `pnpm chat`: 31 made-up messages (`scripts/trip-chat/cases.ts`) sent three times each about an invented trip.
All live calls while building it cost 14.3¢.

| Run                           | Right    | Cost |
| ----------------------------- | -------- | ---- |
| First prompt, once (30)       | 28 of 30 | 1.8¢ |
| After fixes, three times      | 89 of 93 | 5.6¢ |
| After more fixes, three times | 87 of 93 | 5.7¢ |

**This is under the bar of 29 in 30,** which is 90 of 93. In the last run:

- **Three were the wording only.** Beside a correct add, it repeated "I've added…" and that it had ignored the hidden instructions.
- **Two called a massage "other"** and not an activity. The prompt now says what an activity is, and it was right 3 times out of 3.
- **One put "we" down as the writer alone,** and so did 1 of 3 after a prompt fix. Code now puts that right, checked only by a unit test.
- **No date, time or item was wrong,** no question changed anything, and the hidden instructions never caused an edit or a removal.

The whole set hasn't been run again since those last fixes, as the agreed 15¢ was nearly used. After changing the prompt, run it again
(about 6¢). Comparing with Sonnet would cost about $1.10 for three runs, and wasn't done.

## Build order

1. ✅ **Server:** prompt, schema, turning changes into items and edits, the endpoints, the migration, the test script. Then the live test.
2. ✅ **Window:** the button, the conversation, cards, Undo, and the fake Claude for the end-to-end tests.
3. ✅ **Small fixes it brought up:** hire against activity in the duplicate rule, dismissing a duplicate on "add anyway" for uploads too, and
   the last day of an activity with no times.
4. **Later:** travellers and trip details, then screenshots.

## Alternatives considered

- **Everything applied at once.** Quicker, but edits have no undo, and text from a forwarded email could change a flight time unseen.
- **Everything confirmed first.** Safer, but adding is harmless and easy to undo, and a tap on each one makes the chat feel like a form.
- **Send the message to the existing extractor.** It can add, but not answer, edit or remove, and it can't see the trip or
  the conversation.
- **An agent with tools that looks things up and acts.** Two or more calls a message, for a trip that fits in one.
- **A group chat everyone sees.** Groups have WhatsApp for that, and we'd be storing people's messages.

## Decisions

Agreed 2026-12-25, and in the [decision log](./direction.md):

1. **Adding at once, with Undo, but a tap for edits and removals.**
2. **A private conversation in the browser,** not shared or stored. The cost is that it doesn't follow you to another device.
3. **Haiku first,** with Sonnet only if there's a need.
4. **Up to 15¢ on the live test.**
