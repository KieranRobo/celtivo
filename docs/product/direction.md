# Product direction

_Agreed 2026-10-29. Open for review — change this file when the direction changes._

## What Celtivo is

Group travel, minus the admin. One place where a group's trip lives — the plan, the bookings,
the documents and, later, the money — so the organiser stops being the group's spreadsheet and
the group stops scrolling WhatsApp for "what time do you land?".

## The first feature: forward it to the trip

Each traveller gets a private inbound address for the trip, e.g.
`ski-trip-2027-sam-7hd2kq9x@celtivo.space`. They forward any booking email — flights, stays, trains, events, PDF e-tickets — and Celtivo extracts
the details onto a shared **trip board**:

- the itinerary, in order, in local times
- who arrives when, and who hasn't added their travel yet
- where we're staying, check-in times, addresses
- the documents people need to hand during the trip

Trips are full of things no fixed list predicts: a ferry, a ski lesson, a babysitter. The board takes
any of them. AI reads the bookings, the facts are stored in the database, and our code
decides what the page leads with. Design: [trip-page.md](./trip-page.md).

### Why this first

- **Unique value on its own.** "Forward it and the whole group can see it" is something groups
  can't easily get today. Expense splitting alone would compete head-on with Splitwise and
  Tricount, which groups already have installed.
- **Almost zero effort to contribute.** Forwarding an email is the lowest-friction input there is.
  No forms, no app.
- **It builds the data later features need.** Every booking carries an amount and a payer — the
  raw material for expense splitting.
- **It spreads itself.** Every trip sends a link to the whole group.
- **Forwarding sidesteps inbox access.** Scanning Gmail automatically would need Google's
  restricted-scope security assessment (slow, expensive). Forwarding needs none.

### Positioning

Email forwarding isn't new: TripIt and Wanderlog both offer it, but they are built around an
individual traveller or an itinerary planner. Celtivo is **group-first**: who has booked and who
hasn't, who arrives when, nudges for the gaps — and later, who owes whom.

### Risks we design around

1. **It must be useful with one forwarder.** In a group of nine, maybe two people forward
   anything at first. The organiser's emails alone (usually the accommodation) must produce a
   useful board. The gaps then become the group feature: "6 of 9 flights added — waiting on Sam,
   Aoife, Jack" with a nudge.
2. **People need a reason to come back.** Forwarding is one-off; the return visits happen
   _during_ the trip ("what's the address?", "when does Jack land?", "where's my e-ticket?"). The
   board must be excellent on a phone, and later work offline.
3. **Trust depends on accuracy.** One wrong flight time and the group stops trusting the board.
   Extracted data gets a quick review step, every field is editable, and time zones are handled
   deliberately.
4. **Booking emails are sensitive.** They contain passport numbers, addresses, payment details,
   and booking references that can be used to cancel someone's flight. See
   [email-ingestion.md](./email-ingestion.md#privacy-and-security).

## Principles

- **No app and no password to join.** Tap the invite link, add your name, you're in. Accounts
  (email code sign-in) are for organisers and for anyone who wants to forward emails.
- **Mobile-first web.** Every screen is designed for a phone first; the web app is also what the
  mobile apps will wrap.
- **The group sees extracted details, never raw emails.** Booking references are hidden by
  default.
- **Inbound email is untrusted data.** The AI only extracts; it never acts on instructions written
  inside an email.
- **Facts come from the database, never from AI prose.** AI reads bookings into items; the page
  shows only what is stored, and has no AI-written notes.
- **Money is stored as integer minor units** (cents/pence), never floats.
- **Domain logic stays out of the UI.** Shared infrastructure lives in `src/server/`,
  feature logic in `src/features/<name>/server/` (guarded with `server-only`), exposed through
  Route Handlers. Server Actions are thin wrappers over the same functions. A future native client
  could then reuse the API unchanged.

## Deferred — with what we already know

### Expense splitting (after the trip board)

Bookings ingested by the trip board feed it: "Split this?" on any booking with an amount.
Challenges already identified:

- **Rounding.** €10 ÷ 3 = 3.34 + 3.33 + 3.33 — the spare cent must land deterministically.
- **Split types.** Equal, exact amounts, shares, excluding people, one person paying for a couple.
- **Derive balances, never store them.** Edits and deletes are constant.
- **Edit history.** Money arguments are trust arguments — record who changed what, when.
- **Multi-currency.** Fix the rate when the expense is entered (ECB daily rates as the default,
  user override allowed), settle in one trip currency.
- **Settling up.** Suggest the fewest transfers (a greedy algorithm is fine; explain the "why").
  **Record** payments and link out to Monzo.me / Revolut / PayPal.me / IBAN — never hold or move
  money ourselves (FCA / e-money regulation).
- **Identity.** Duplicate names, claiming a name later, can't delete a member with a balance.

Suggested v1: equal / exact / shares splits, one settlement currency with per-expense foreign
currency at a fixed rate, balances, suggested transfers, mark-as-paid, edit history.

### Mobile apps (once there's something worth putting in the stores)

- **Approach: Capacitor** wrapping the live site (`server.url` → celtivo.com). One codebase; web
  deploys reach the apps instantly. A bundled static export is not an option because the app
  relies on Route Handlers, Server Actions and Cache Components.
- **Why not React Native:** every screen would be built twice (web must stay complete because most
  guests never install anything). Revisit only if mobile becomes the primary surface or needs
  heavy offline/native interaction — the API-first structure above keeps that door open.
- **Apple Guideline 4.2** rejects "just a website" apps: ship with native value — push
  notifications, the share sheet, camera for receipts, haptics.
- **Sign-in:** Google blocks OAuth in embedded webviews; email codes avoid this. Offering Google
  sign-in also obliges Sign in with Apple.
- **Invite links** open the app when installed via universal links / app links
  (`/.well-known/apple-app-site-association`, `assetlinks.json`).
- **Costs:** Apple Developer Program $99/year; Google Play $25 once. Free development is possible
  on simulators/emulators and your own devices, but push, universal links and TestFlight need the
  paid Apple account. New personal Google Play accounts must run a closed test (12 testers, 14
  days) before going public — start that clock early. Enrolling as a company needs a D-U-N-S
  number (free, 1–2 weeks).
- **Store requirements:** privacy policy URL, support URL, privacy labels / data safety form,
  in-app account deletion, screenshots.
- **Payments:** real-world services (travel, splitting bills) are exempt from in-app purchase
  rules; Stripe is fine.

A cheap first step is making the web app an installable PWA (`app/manifest.ts`, safe-area
insets).

### Planning and booking

Polls, date-finding and stay shortlists come after the trip board. In-app booking and "each
friend pays their own share to the booking" (Stripe Connect, regulated payments) are a much later,
separate project.

## Decision log

| Date       | Decision                                                       | Why                                                                                |
| ---------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 2026-10-29 | Email-forwarding trip board is the first feature               | Unique standalone value; builds the data expenses need; avoids a Splitwise fight   |
| 2026-10-29 | Expense splitting follows, fed by ingested bookings            | Pairs with the board ("split this?") instead of competing on its own               |
| 2026-10-29 | Extraction: schema.org markup first, Claude as fallback        | Free and exact where present; AI handles the long tail                             |
| 2026-10-29 | Record settlements, never move money                           | Holding or moving funds brings FCA / e-money regulation                            |
| 2026-10-29 | Mobile via Capacitor wrapping the live site, not React Native  | One codebase; web must stay complete for guests who never install anything         |
| 2026-10-29 | Business logic in server modules exposed via Route Handlers    | Keeps Server Actions thin and leaves a native client possible without a rewrite    |
| 2026-10-29 | Trip URLs are `/trip/<name-slug>-<5 random chars>`             | Readable, unique without a lookup, and not guessable from the trip name alone      |
| 2026-10-29 | Inbound mail via Cloudflare Email Routing on `celtivo.space`   | Free and in our stack; a celtivo.com subdomain would take over celtivo.com's MX    |
| 2026-10-29 | Trip address is `<name-slug>-<token>@celtivo.space`            | Catch-all routes any address; only the token is looked up, so renames are safe     |
| 2026-10-29 | Raw emails go to R2, written by the Email Worker first         | Survives app downtime (Workers can't temp-fail); ~free; no new data processor      |
| 2026-10-30 | Bookings: shared `bookings` table + a detail table per kind    | Board, review and dedupe work across kinds; each kind keeps its own shape          |
| 2026-10-30 | Extraction job runs in the app; `inbound_emails` is its queue  | No new service or dependency; NOTIFY wakes it, a poll backs it up                  |
| 2026-10-30 | Extractors are pluggable per booking kind; flights first       | New kinds plug in without touching the pipeline, job or Claude call                |
| 2026-10-30 | Default extraction model: Claude Haiku 5.5                     | Cost first; to be checked against real emails with `pnpm extract`                  |
| 2026-12-23 | One table for any kind of trip item; only flights add detail   | Unusual items aren't lost; replaces the per-kind tables of 2026-10-30              |
| 2026-12-23 | One general extractor beside flights; all email goes to AI     | A keyword filter can't spot the unexpected; ~0.1¢ an email                         |
| 2026-12-23 | AI arranges the page from ready-made blocks, writes no HTML    | Facts stay exact and layout stable; ~0.1–0.4¢ an update                            |
| 2026-12-23 | The page plan is saved; it regenerates on change, not on view  | Cost follows emails, not traffic; the page works when AI is down                   |
| 2026-12-23 | Predictable gaps (no return flight, who's missing) are code    | Haiku mentioned a planted one in only 1 of 10 test plans                           |
| 2026-12-23 | Screenshots and pasted text are accepted alongside email       | Many plans never arrive by email; same extraction, ~0.15¢ a screenshot             |
| 2026-12-23 | The uploader confirms what was read from an image              | Look-alike characters in references were misread in every test run                 |
| 2026-12-23 | Extraction schema: 13 nullable fields, sent as our own JSON    | The live API refused 17, and the SDK's Zod helper leaves enums unenforced          |
| 2026-12-23 | Skip the real-bookings accuracy test for now                   | Get storage and the timeline in front of a trip sooner; still to be done           |
| 2026-12-23 | Drop old flights when `trip_items` arrives; keep trips, emails | Not worth converting; their emails can be read again                               |
| 2026-12-23 | Same reference on different dates is added and flagged         | A return sent separately or a changed booking would otherwise vanish               |
| 2026-12-23 | Store booking prices now, as a private field                   | Expense splitting needs them, and raw emails are deleted after 30 days             |
| 2026-12-23 | Log every Claude call; show the trip's total to everyone       | Real costs are visible while testing; the line is easy to remove later             |
| 2026-12-24 | Never store uploaded images or pasted text                     | Read in memory, then gone: no bucket to secure or empty; replaces the R2 plan      |
| 2026-12-24 | Only the uploading browser can check an upload, by a secret    | No accounts yet, and the check screen shows references and door codes              |
| 2026-12-24 | Likely duplicates of an upload are offered, never merged       | References in images are often misread, so only the uploader can tell              |
| 2026-12-24 | Emails and uploads share one daily AI cap                      | One limit on what a trip can cost, however bookings arrive                         |
| 2026-12-24 | The page step finds changes by comparing hashes of the items   | Emails, uploads and later edits all count without each having to say so            |
| 2026-12-24 | Hide the notes when an item changes, until the next plan       | A wrong note is worse than none; the facts are always current                      |
| 2026-12-24 | `TRIP_PAGE=off` shows the page without Claude's words          | A way back that needs no deploy or database change                                 |
| 2026-12-24 | Tell Claude today's date only from a week before the trip      | It wrote countdowns that would go stale; daily updates only start then             |
| 2026-12-24 | The trip page leads with what's on now, then what's next       | Mid-trip that is the question people open it with                                  |
| 2026-12-24 | Code orders the page by the clock; Claude only adds words      | It has to be right to the minute, and work with the AI off                         |
| 2026-12-24 | Travellers are names without accounts, picked per browser      | No sign-up to join; a label only, so it never unlocks anything private             |
| 2026-12-24 | Anyone with the link can edit the traveller list               | Without accounts an organiser-only rule couldn't be enforced                       |
| 2026-12-24 | A forwarding address per traveller; the trip's still works     | Attributes email from any inbox with nothing to register                           |
| 2026-12-24 | The list of names replaces the group size question             | The two could disagree, and "6 of 9 added" needs names                             |
| 2026-12-24 | Open trip pages poll for changes; nothing is pushed            | One cheap query, no open connections to manage, and it survives restarts           |
| 2026-12-24 | Hold page updates while an upload is unfinished                | A refresh can become a full reload, which would lose what's typed                  |
| 2026-12-24 | Arrivals come from code, with two or more flight bookings      | Always there, and one booking is already shown in full on the board                |
| 2026-12-24 | Remove Claude's page plan: alerts, checklists, notes           | The clock orders the page; one clash missed in 6 of 20 plans, some notes wrong     |
| 2026-12-24 | Clash alerts return only if real trips show the need           | Two of five trips with a missed clash, then 19 of 20 found with no wrong facts     |
| 2026-12-24 | Keep the unused `trip_pages` table for one release             | Dropping it in the same deploy would break the old version and rollback            |
| 2026-12-25 | Logs follow a trip by its id; `LOG_CONTENT=on` adds content    | Shows each step while testing, without private data unless asked for               |
| 2026-12-25 | The board is a day-by-day timeline, empty days included        | A day of travel read as unrelated cards, and gaps between them weren't shown       |
| 2026-12-25 | On a free day the board leads with today                       | "Check out in 4 days" isn't what anyone opens the page for                         |
| 2026-12-25 | Check-in waits for the group's arrival, if all travel together | A group on a coach at 15:00 hasn't checked in; separate arrivals keep the set time |
| 2026-12-25 | A booking naming as many people as are going is everyone's     | Nicknames can't be matched by name, and a wrong name is worse than none            |
| 2026-12-25 | Place and dates are read from bookings, never saved            | Always up to date; what isn't clear is left out                                    |
| Date       | Decision                                                       | Why                                                                                |
| ---------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------   |
| 2026-10-29 | Email-forwarding trip board is the first feature               | Unique standalone value; builds the data expenses need; avoids a Splitwise fight   |
| 2026-10-29 | Expense splitting follows, fed by ingested bookings            | Pairs with the board ("split this?") instead of competing on its own               |
| 2026-10-29 | Extraction: schema.org markup first, Claude as fallback        | Free and exact where present; AI handles the long tail                             |
| 2026-10-29 | Record settlements, never move money                           | Holding or moving funds brings FCA / e-money regulation                            |
| 2026-10-29 | Mobile via Capacitor wrapping the live site, not React Native  | One codebase; web must stay complete for guests who never install anything         |
| 2026-10-29 | Business logic in server modules exposed via Route Handlers    | Keeps Server Actions thin and leaves a native client possible without a rewrite    |
| 2026-10-29 | Trip URLs are `/trip/<name-slug>-<5 random chars>`             | Readable, unique without a lookup, and not guessable from the trip name alone      |
| 2026-10-29 | Inbound mail via Cloudflare Email Routing on `celtivo.space`   | Free and in our stack; a celtivo.com subdomain would take over celtivo.com's MX    |
| 2026-10-29 | Trip address is `<name-slug>-<token>@celtivo.space`            | Catch-all routes any address; only the token is looked up, so renames are safe     |
| 2026-10-29 | Raw emails go to R2, written by the Email Worker first         | Survives app downtime (Workers can't temp-fail); ~free; no new data processor      |
| 2026-10-30 | Bookings: shared `bookings` table + a detail table per kind    | Board, review and dedupe work across kinds; each kind keeps its own shape          |
| 2026-10-30 | Extraction job runs in the app; `inbound_emails` is its queue  | No new service or dependency; NOTIFY wakes it, a poll backs it up                  |
| 2026-10-30 | Extractors are pluggable per booking kind; flights first       | New kinds plug in without touching the pipeline, job or Claude call                |
| 2026-10-30 | Default extraction model: Claude Haiku 5.5                     | Cost first; to be checked against real emails with `pnpm extract`                  |
| 2026-12-23 | One table for any kind of trip item; only flights add detail   | Unusual items aren't lost; replaces the per-kind tables of 2026-10-30              |
| 2026-12-23 | One general extractor beside flights; all email goes to AI     | A keyword filter can't spot the unexpected; ~0.1¢ an email                         |
| 2026-12-23 | AI arranges the page from ready-made blocks, writes no HTML    | Facts stay exact and layout stable; ~0.1–0.4¢ an update                            |
| 2026-12-23 | The page plan is saved; it regenerates on change, not on view  | Cost follows emails, not traffic; the page works when AI is down                   |
| 2026-12-23 | Predictable gaps (no return flight, who's missing) are code    | Haiku mentioned a planted one in only 1 of 10 test plans                           |
| 2026-12-23 | Screenshots and pasted text are accepted alongside email       | Many plans never arrive by email; same extraction, ~0.15¢ a screenshot             |
| 2026-12-23 | The uploader confirms what was read from an image              | Look-alike characters in references were misread in every test run                 |
| 2026-12-23 | Extraction schema: 13 nullable fields, sent as our own JSON    | The live API refused 17, and the SDK's Zod helper leaves enums unenforced          |
| 2026-12-23 | Skip the real-bookings accuracy test for now                   | Get storage and the timeline in front of a trip sooner; still to be done           |
| 2026-12-23 | Drop old flights when `trip_items` arrives; keep trips, emails | Not worth converting; their emails can be read again                               |
| 2026-12-23 | Same reference on different dates is added and flagged         | A return sent separately or a changed booking would otherwise vanish               |
| 2026-12-23 | Store booking prices now, as a private field                   | Expense splitting needs them, and raw emails are deleted after 30 days             |
| 2026-12-23 | Log every Claude call; show the trip's total to everyone       | Real costs are visible while testing; the line is easy to remove later             |
| 2026-12-24 | Never store uploaded images or pasted text                     | Read in memory, then gone: no bucket to secure or empty; replaces the R2 plan      |
| 2026-12-24 | Only the uploading browser can check an upload, by a secret    | No accounts yet, and the check screen shows references and door codes              |
| 2026-12-24 | Likely duplicates of an upload are offered, never merged       | References in images are often misread, so only the uploader can tell              |
| 2026-12-24 | Emails and uploads share one daily AI cap                      | One limit on what a trip can cost, however bookings arrive                         |
| 2026-12-24 | The page step finds changes by comparing hashes of the items   | Emails, uploads and later edits all count without each having to say so            |
| 2026-12-24 | Hide the notes when an item changes, until the next plan       | A wrong note is worse than none; the facts are always current                      |
| 2026-12-24 | `TRIP_PAGE=off` shows the page without Claude's words          | A way back that needs no deploy or database change                                 |
| 2026-12-24 | Tell Claude today's date only from a week before the trip      | It wrote countdowns that would go stale; daily updates only start then             |
| 2026-12-24 | The trip page leads with what's on now, then what's next       | Mid-trip that is the question people open it with                                  |
| 2026-12-24 | Code orders the page by the clock; Claude only adds words      | It has to be right to the minute, and work with the AI off                         |
| 2026-12-24 | Travellers are names without accounts, picked per browser      | No sign-up to join; a label only, so it never unlocks anything private             |
| 2026-12-24 | Anyone with the link can edit the traveller list               | Without accounts an organiser-only rule couldn't be enforced                       |
| 2026-12-24 | A forwarding address per traveller; the trip's still works     | Attributes email from any inbox with nothing to register                           |
| 2026-12-24 | The list of names replaces the group size question             | The two could disagree, and "6 of 9 added" needs names                             |
| 2026-12-24 | Open trip pages poll for changes; nothing is pushed            | One cheap query, no open connections to manage, and it survives restarts           |
| 2026-12-24 | Hold page updates while an upload is unfinished                | A refresh can become a full reload, which would lose what's typed                  |
| 2026-12-24 | Arrivals come from code, with two or more flight bookings      | Always there, and one booking is already shown in full on the board                |
| 2026-12-24 | Remove Claude's page plan: alerts, checklists, notes           | The clock orders the page; one clash missed in 6 of 20 plans, some notes wrong     |
| 2026-12-24 | Clash alerts return only if real trips show the need           | Two of five trips with a missed clash, then 19 of 20 found with no wrong facts     |
| 2026-12-24 | Keep the unused `trip_pages` table for one release             | Dropping it in the same deploy would break the old version and rollback            |
| 2026-12-25 | Logs follow a trip by its id; `LOG_CONTENT=on` adds content    | Shows each step while testing, without private data unless asked for               |
| 2026-12-25 | Hide every ticket number, found by the words around it         | One booking can hold several, and hiding all codes would lose flights and stops    |
