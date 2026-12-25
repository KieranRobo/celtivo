# Roadmap

The build plan for the first feature — the email-forwarding trip board — and what follows. Why
it's ordered this way is in [direction.md](./direction.md); pipeline details are in
[email-ingestion.md](./email-ingestion.md).

## Working on a phase

Each phase is sized so that one Claude session (or a few) can scope it, then build it:

1. Start a session with: _"Scope phase N from docs/product/roadmap.md."_ The session reads this
   file plus the linked docs, resolves the open questions with you, and writes a detailed plan.
2. Build it in the same or a later session.
3. Update this file in the same change: tick the phase's status, move resolved open questions
   into the decision log in `direction.md`, and adjust later phases if something was learned.

Status: ⬜ not started · 🟨 in progress · ✅ done

## Already built

- Landing page, with three made-up example trips on the real board, and the create-trip screen, which
  asks one question at a time.
- `POST /api/trips` — validates with Zod and saves the trip to Postgres (Drizzle).
- Trip dashboard at `/trip/<name-slug>-<5 random chars>` (e.g. `/trip/ski-trip-2027-k3x9q`):
  creating a trip lands there; it shows the trip's details and a copy-link button.
- `GET /api/health`, Docker image, deployed on Dokploy behind Cloudflare.

---

## Getting to a first real test

The order that puts something usable in front of a real group soonest, one pull request each:

1. **2c, extraction only.** 🟨 Built, and accurate on made-up bookings. ⬜ Not done: running it on real
   ones. We chose on 2026-12-23 to skip that for now and go on to step 2, so accuracy on real bookings
   is still unknown.
2. **2c, storage and a plain timeline.** 🟨 Built, not deployed. Deploying drops the flights stored so far
   and keeps trips and emails (see [trip-page.md](./trip-page.md#moving-from-the-old-tables)). Once
   deployed, a real trip can use it.
3. **2d, screenshots and pasted text.** 🟨 Built, not deployed. ⬜ Not done: trying it on a real phone.
4. **1a, travellers.** 🟨 Built, not deployed. Names without accounts, so a real group can see who added
   what.
5. **3a, the board.** 🟨 Built, not deployed, along with open pages updating themselves. ⬜ Not done: checking it
   against real trips.

Accounts and sender checks (phase 1b, the rest of 2b) can wait while only people we know use it, and
must be done before anyone else does.

---

## Phase 0 — Extraction prototype ⬜

**Goal:** prove extraction is accurate enough and learn what it really costs, before building
any infrastructure.

**Scope**

- `scripts/extract-booking.ts`: `.eml` → schema.org check → HTML-to-text → Claude extraction
  with structured output → Zod-validated booking.
- `fixtures/emails/` with 30–50 real confirmation emails (flights, Airbnb, Booking.com, hotels,
  trains, events, PDF e-tickets, a reschedule, a cancellation). **Real emails contain personal
  data — keep them out of git** (gitignored folder, or anonymised copies only).
- A draft `bookingSchema` in `src/features/bookings/schema.ts` — the start of the real one.
- Output per email: the extracted booking, which path produced it (schema.org / AI), tokens,
  and cost.
- Compare models on the same set; record accuracy (especially times and time zones) and cost.

**Out of scope:** the database, inbound email, any UI.

**Done when:** we have accuracy and cost numbers per model, a chosen default model, and a list
of email types that fail.

**Open questions:** which model meets the accuracy bar? How often is schema.org markup present
in practice? Are PDFs needed in v1?

---

## Phase 1 — Foundations: database, accounts, real trips 🟨

**Goal:** trips and members exist for real, and people can sign in.

**1a — Travellers, without accounts** 🟨 built, not deployed

- ✅ Creating a trip asks for your name and who else is going. This replaces "How many of you?".
- ✅ Opening the trip asks "Who are you?" and remembers the answer in that browser, per trip. People can
  add themselves, or choose "Just looking"; uploading needs a name.
- ✅ Anyone can add, rename and remove travellers. A removed one keeps their row, so what they added keeps
  their name, and adding the same name again brings them back.
- ✅ Each upload and forwarded email records its traveller, shown as "Added by Sam" on the board.
- ✅ Each traveller has their own forwarding address
  ([design](./email-ingestion.md#whose-email-it-is)).
- A picked name is a label, not a login. It must never unlock anything private: unconfirmed uploads still
  belong to the browser that made them.
- "Added by" isn't "who it's for", which is [phase 3d](#phase-3--the-trip-board-).

**1b — Accounts** ⬜

**Scope**

- Postgres on Dokploy; Drizzle ORM, migrations, a local dev database (docker compose).
- `src/server/db` (client, `server-only`), env var handling, Dokploy env setup.
- Tables: users, user_emails, and a link from `travellers` to a user (see the data model sketch in email-ingestion.md).
- Sign-in by **email one-time code** (works in mobile webviews later; no passwords).
- ~~Real trip creation; joining with just a name~~ — done in 1a, on the trip page itself.
- ~~Trip page shell at `/trip/<slug>`~~ — done; slugs carry a random suffix (decision log).
- Build `/sign-in` (currently 404s).

**Out of scope:** inbound email, bookings.

**Done when:** an organiser can sign in, create a trip, share the link, and see who has joined —
on the deployed site.

**Open questions:** auth library (Better Auth / Auth.js / a small hand-rolled email-code flow)?
Which provider sends transactional email (codes, nudges)? How does a traveller who joined by name
later claim that name with an email?

---

## Phase 2 — Inbound email pipeline 🟨

**Goal:** an email forwarded to a trip's address becomes a stored, extracted booking awaiting
review.

**Scope**

Split into four slices. 2a doesn't need phase 1's accounts, so it can be built first.

**2a — Receive and store** ✅ (see
[email-ingestion.md](./email-ingestion.md#receive-and-store-phase-2a))

- Per-trip address `<name-slug>-<token>@celtivo.space`: Email Routing catch-all on the
  dedicated domain → Email Worker, which saves the raw message to R2 and then calls
  `POST /api/inbound/email` (shared-secret check).
- `trips.inboundToken`, `inbound_emails` row with status `received`, dedupe on message-id.
- Unknown addresses bounce; R2 lifecycle deletes raw mail after 30 days.
- Local path: `pnpm inbound:send <file.eml> <trip-address>`, with `.inbound/` standing in for R2.
- Done when: an email sent to a trip's address on production appears in a basic list on its
  dashboard, and the raw message is in R2.

**2b — Extract** 🟨 flights built (see
[email-ingestion.md](./email-ingestion.md#extract-phase-2b))

- ✅ Extraction job inside the app; `inbound_emails` is the queue, woken by NOTIFY from the
  endpoint, with a 1-minute poll as backstop.
- ✅ Flights first: schema.org, then Claude (Haiku 5.5) with structured output. Replaced by the
  general extractor in 2c.
- ✅ Dedupe on message-id and booking reference; per-trip daily Claude cap; tokens logged per
  email.
- ✅ Flights and each email's status on the trip dashboard.
- ⬜ Sender rules: verified member addresses only, SPF/DKIM pass; others to an approval queue
  (needs phase 1 accounts).
- ⬜ Measure Haiku's accuracy on real emails with `pnpm extract` (now part of 2c, and skipped for now).

**2c — Any trip item** 🟨 (see [trip-page.md](./trip-page.md))

- ✅ First, without the database: the general extractor in `pnpm extract`, taking `.eml` files, images and
  text. The schema is confirmed on the live API, with
  [accuracy and cost](./trip-page.md#on-the-live-api) recorded for the made-up set.
- ⬜ Run it on 20 or more real bookings of different kinds, and record accuracy and cost. Skipped for
  now by choice (2026-12-23), not done.
- ✅ `trip_items` replaces `bookings`: date-only times, private details, booking prices (private) and new
  duplicate matching. Old flights are dropped, not converted.
- ✅ Every email goes to Claude. schema.org markup still wins for the flights it describes, but no longer
  stops the rest of the email being read. The flight pipeline is gone.
- ✅ Failed checks keep the item and flag it, rather than dropping it.
- ✅ The dashboard lists every kind of item in a plain timeline (later the page's fallback).
- ✅ Every Claude call is logged in `ai_calls`, and the trip page shows the total to everyone for now.
- ✅ `pnpm inbound:reread <email-id>` reads a stored email again.
- Done when: a hotel, a car, a restaurant, a package and something unusual, all from real emails, show
  correctly on the dashboard, and no booking reference or door code appears in shared text.

**2d — Screenshots and pasted text** 🟨 (see
[trip-page.md](./trip-page.md#reading-screenshots-and-pasted-text))

- ✅ "Add something" on the trip page: up to 10 images, or pasted text. Same extraction as email.
- ✅ The images and text are read during the upload request and never stored. `trip_uploads` holds only what
  was read, until it's confirmed or discarded (7 days at most). 20 uploads per trip per day.
- ✅ "Is this right?": every field editable before an upload reaches the trip, visible only to the browser
  that uploaded it. Likely duplicates are offered, never merged.
- ✅ Upload calls count towards the daily AI cap and the AI cost on the trip page.
- ⬜ Try it on a real iPhone and Android phone, on the deployed site.
- Later: images and PDFs attached to forwarded emails.
- Done when: from a phone, a real app screenshot, a chat and a photographed ticket each become correct
  items after confirming.

**Out of scope:** the board UI beyond a basic list for testing.

**Done when:** forwarding a real booking email from a member's address produces a correct
pending booking within a minute on production, and duplicates and unknown senders are handled.

**Open questions:** is Haiku 5.5 accurate enough on real emails?

---

## Phase 3 — The trip board 🟨

**Goal:** the thing people actually use — on a phone first.

**3a — The board** 🟨 (needs 2c, not accounts; design in [trip-page.md](./trip-page.md))

- ✅ [The board](./trip-page.md#the-board): led by what's on now and next, in a colour per category, all worked out in
  code.
- ✅ A [day-by-day timeline](./trip-page.md#the-board) with journeys, gaps between plans, free days and check-in after
  arriving, and [where a ride starts and ends](./trip-page.md#where-a-journey-starts-and-ends).
- ✅ [The way back](./trip-page.md#the-way-there-and-the-way-back) isn't taken for a duplicate, and
  ["Looks right"](./trip-page.md#saying-it-looks-right) clears a "Check this" for everyone.
- ✅ Arrivals, and missing return flights, found by code. ⬜ "6 of 9 added", once members exist.
- ✅ Claude's page plan (layout, clash alerts, checklists, notes) was built, then
  [removed](./trip-page.md#the-page-plan-tried-and-removed).
- ⬜ Drop the unused `trip_pages` table, once the version without the plan is live and won't be rolled back. It needs
  a migration, and SQL in `scripts/rollback/` to recreate it.
- ✅ An open page updates itself, by polling (see
  [trip-page.md](./trip-page.md#keeping-an-open-page-up-to-date)). ⬜ Not tried in Safari.
- ✅ [Edit and delete](./trip-page.md#editing-and-deleting) anything on the trip, whoever added it, with undo.
  ⬜ Not done: trying it on a real phone, and a list of deleted items to bring one back after Undo has gone.
- ⬜ After about five real trips, list the clashes the board didn't make obvious, and decide whether
  [clash alerts come back](./trip-page.md#the-page-plan-tried-and-removed).
- Done when: forwarding a new email updates the page within two minutes, and opening it makes no AI call.
  Both true locally on made-up trips; not yet on production.

**3b — The group features** (needs phase 1 accounts)

- ~~Review step: "check this" cards for pending bookings, every field editable, confirm or discard.~~ Done in 3a, by
  editing or deleting the item.
- **Who arrives when**, and **who's missing** ("6 of 9 flights added") with a nudge (email; WhatsApp
  share link).
- ~~Map the people on items to members (fuzzy name match + confirm).~~ Done in 3d, with the names people pick.
- "How to forward" help: copy address, add as contact, short instructions per mail app.
- Privacy defaults: booking references hidden; raw emails never shown.
- Documents attached to bookings (e-tickets) viewable by the travellers on them.

**Out of scope:** expenses, polls, offline support.

**Done when:** a real group can run a real trip on it — the organiser forwards the stay, others
forward flights, everyone can see arrivals on their phone.

**Open questions:** the four in [trip-page.md](./trip-page.md#open-questions-for-review).

**3c — The trip chat** 🚧 built, not yet used on a real trip (needs 3a, not accounts; design in [trip-chat.md](./trip-chat.md))

- Ask about the trip, and add, edit or remove items in your own words, through the checks and saving that uploads and
  the Edit form use.
- Not in it yet: travellers, the trip's own details, and screenshots.
- Done when: "we'll be skiing from 31st Dec to 4th Jan" puts the right activity on a real trip from a phone, and an
  edit or removal never happens without a tap.

**3d — Who's on what** 🟨 built, not yet used on a real trip (needs 3a, not accounts; design in
[trip-page.md](./trip-page.md#whos-on-what))

- ✅ Every plan is for everyone, for certain people, or not said. It's filled in from the names on a booking where they're
  clear, and asked on the board and in "Is this right?" where they aren't.
- ✅ Whose a booking name is ("James is Jimmy") is asked once and remembered for the trip.
- ✅ Each person's board leads with their own plans and shows other people's small, with a "Just mine" switch.
- ✅ The same flight booked separately is one card.
- ✅ A plan added in the chat is for whoever they said.
- ⬜ Asking the chat to change who's on a plan works through the names it gives, but hasn't been tried on real Claude. "The
  skis are for all of us" doesn't work yet: its prompt leaves names out for "we".
- ⬜ Not done: trying it on a real phone, and in Safari.
- Done when: a group that travels separately each see their own flight first, without anyone explaining it.

---

## Phase 4 — Hardening ⬜

**Goal:** handle the messy reality before inviting strangers.

**Scope**

- Reschedules and cancellations update existing bookings.
- PDF e-tickets and boarding passes (if not already done).
- Time zone and date-format edge cases from phase 0's failure list.
- Retention job: delete raw emails/attachments after the agreed period.
- Rotate a trip's address; remove a member; delete account (required later by the app stores).
- Error monitoring and basic product analytics.

**Done when:** the failure list from phase 0 and real usage is worked through, and retention and
deletion run automatically.

---

## Phase 5 — Launch readiness ⬜

**Goal:** ready for people who don't know us.

**Scope**

- ~~Landing page copy rewritten around "forward your bookings to the trip"~~ — done 2026-12-25.
- Privacy policy and terms; `/support` page (currently 404s).
- Installable PWA: `app/manifest.ts`, icons, safe-area insets.
- Data-processing terms with every provider in the pipeline.

**Done when:** a stranger can find the site, understand it, sign up, and run a trip without help.

---

## Later

Not yet scoped into phases; notes are in [direction.md](./direction.md#deferred--with-what-we-already-know).

- **Expense splitting** — "split this?" from bookings, then manual expenses, balances and settle-up.
- **Mobile apps** — Capacitor shell, push notifications, share-to-Celtivo, universal links.
- **Planning tools** — polls, date-finding, stay shortlists.
- **Booking and payments** — in-app booking; each friend pays their own share.
