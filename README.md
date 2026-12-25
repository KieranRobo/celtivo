# Celtivo

Group travel, minus the admin — [celtivo.com](https://celtivo.com).

## Getting started

```bash
pnpm install
cp .env.example .env.local
pnpm db:up        # local Postgres in Docker on :5432
pnpm dev          # http://localhost:3000 — applies pending migrations on start
```

Or run everything with sample trips and no API key: `pnpm dev:fake`
([Running without Claude](#running-without-claude)).

| Script                | What it does                                         |
| --------------------- | ---------------------------------------------------- |
| `pnpm dev`            | Dev server (Turbopack)                               |
| `pnpm dev:fake`       | Dev server with a fake Claude and sample trips       |
| `pnpm fake:claude`    | Only the fake Claude, for tests                      |
| `pnpm build`          | Production build                                     |
| `pnpm check`          | Typecheck + lint + format check + unit tests         |
| `pnpm test`           | Vitest in watch mode                                 |
| `pnpm test:e2e`       | Playwright, desktop + mobile (builds the app first)  |
| `pnpm format`         | Prettier (also sorts Tailwind classes)               |
| `pnpm db:up`          | Start the local Postgres (`docker compose`)          |
| `pnpm db:generate`    | Write a SQL migration from changes to the schema     |
| `pnpm db:migrate`     | Apply pending migrations to `DATABASE_URL`           |
| `pnpm db:studio`      | Browse the database in Drizzle Studio                |
| `pnpm inbound:send`   | Run an `.eml` through the inbound pipeline locally   |
| `pnpm inbound:reread` | Read a stored email again, replacing its items       |
| `pnpm inbound:deploy` | Deploy the inbound Email Worker to Cloudflare        |
| `pnpm extract`        | Read trip items from emails and images (no database) |
| `pnpm chat`           | Test the trip chat on real Claude (no database)      |

## Running without Claude

```bash
pnpm install
pnpm dev:fake     # http://localhost:3000, with no .env.local needed
```

This starts Postgres if it isn't running, a fake Claude, and the dev server. It prints links to five sample trips
(empty, upcoming, mid-trip, a ski trip and one where people fly separately) and a command that forwards a sample email. Nothing it does costs money.

The app is unchanged: its Anthropic client is sent to the fake by `ANTHROPIC_BASE_URL`. The code is in
`scripts/fake-claude/`.

**What it reads.** The fake understands nothing, so the same input always gives the same items. Each line like these,
in pasted text or an email, becomes an item:

```
stay: Hotel Falso | start=+1 15:00 | end=+4 11:00 | zone=Europe/Madrid | where=Calle Inventada 12 | ref=ABC123 | Breakfast=Included
flight: FK101 | with=Fake Air | from=LGW | to=AGP | start=2027-06-11 09:10 | zone=Europe/London | endzone=Europe/Madrid
```

- It starts with a category: `flight`, `stay`, `transport`, `food`, `activity` or `other`.
- `+1` is a day after today. Leave out the time for a date only.
- `where` is the place. For a ride that's where it leaves from, and `to` is where it arrives.
- The other fields it knows are `people` (separated by commas), `price` (`384.00 EUR`), `code` (kept private), `kind`
  and `summary`. Anything else becomes a detail.
- Flights with the same `ref` are legs of one booking.
- Any other text becomes one item named after its first line or the email's subject, marked as a guess.

**Cases to test.** Put a trigger anywhere in the text or email. Images can't hold one, so their width in pixels picks the
case; there's one of each in `scripts/fake-claude/samples/`.

| Trigger          | Image          | What happens                                                             |
| ---------------- | -------------- | ------------------------------------------------------------------------ |
| none             | `one-item.png` | One item from an image, or as above from text                            |
| `[fake:several]` | `several.png`  | Three items: a stay, a meal and a flight                                 |
| `[fake:check]`   | `check.png`    | An item that ends before it starts, so it needs checking                 |
| `[fake:nothing]` | `nothing.png`  | Nothing found                                                            |
| `[fake:missing]` | `missing.png`  | A stay is listed but never filled in                                     |
| `[fake:error]`   | `error.png`    | The API answers 500. `[fake:error-529]` picks another status             |
| `[fake:refusal]` | `refusal.png`  | Claude declines to read it                                               |
| `[fake:slow]`    | —              | The answer takes 5 seconds. Can be combined with another trigger or line |

An email that gets a 500 is tried again after a minute; a 400 fails at once.

**The chat.** The lines above work in a chat message too, and add at once. It also knows:

- "We will be skiing from 31st Dec - 4th Jan", with any dates
- `edit: Hotel Falso | start=+2 16:00`, by the item's title. It knows `title`, `start`, `end`, `where`, `ref`, `code` and `people`
- `remove: Hotel Falso`, or `remove: everything`
- `[fake:error]`, `[fake:refusal]` and `[fake:slow]`, as above. With a line, `[fake:retry]` gets the first answer wrong and `[fake:wrong]` every one

Anything else gets an answer about the items it names.

**Settings.** `PORT` (default 3000), `FAKE_CLAUDE_PORT` (4010) and `FAKE_DATABASE_URL` change where things run. Two
copies need their own of all three. `.env.local` can't override any setting that matters here, including the key.

**Data.** It uses its own database, `celtivo_fake`, so `pnpm dev` with a real key never picks up what it leaves behind.
Each start moves the sample trips' dates to today and keeps what you added, edited or deleted. To start again, stop it and run
`docker compose exec db dropdb -U celtivo celtivo_fake`. It refuses a database that isn't on this machine, or whose
name doesn't end in `_fake`.

**Only the fake,** for tests that start the app themselves: run `pnpm fake:claude`, wait for
`http://127.0.0.1:4010/health`, and start the app with `ANTHROPIC_BASE_URL=http://127.0.0.1:4010` and
`ANTHROPIC_API_KEY=fake-key-for-local-use`. The fake refuses any other key. Forwarded emails need
`next dev`, or a stand-in for R2 like the one in `e2e/start-fakes.ts`: a production build reads them only from R2.

The answers must fit the schema in `src/features/extraction/items/schema.ts`, and
`scripts/fake-claude/fake-claude.test.ts` checks that with the app's own code. It can't show whether the real API accepts
a schema, or how well Claude reads something: that still takes `pnpm extract`.

## End-to-end tests

```bash
pnpm exec playwright install chromium   # once
pnpm test:e2e
```

This builds the app and runs that production build, on a desktop and a phone screen, with the
[fake Claude](#running-without-claude) and a stand-in for R2. Nothing real is used, whatever is in `.env.local`.

- **Database:** `celtivo_e2e_fake` on the local Postgres, emptied at the start of every run. `E2E_DATABASE_URL` changes
  it; the name must end in `_e2e_fake`.
- **Ports:** 3100 to 3102. `E2E_PORT` changes the first. It stops if one is taken, rather than test whatever is there.
- **Screenshots** of the trip page are in `test-results/`, for looking through. Nothing compares them.
- To run some of the tests: `pnpm test:e2e email --project mobile`. Running `playwright test` directly skips making the
  database.
- **A new test** makes its own trip (`e2e/trip.ts`), so tests can run in any order. Only the screenshots use the sample
  trips.

## Docker

The image is a multi-stage build on `node:24-alpine` using Next's `standalone` output, so
the final image carries only the traced runtime files and runs as a non-root user.

```bash
docker compose up --build        # http://localhost:3000
# or
docker build -t celtivo .
docker run --rm -p 3000:3000 celtivo
```

`docker compose up` also starts a local Postgres and points the app at it.

`GET /api/health` returns `{"status":"ok"}` and backs the image's `HEALTHCHECK`. Set
`PORT` to change the port the server listens on inside the container.

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs one job, **Check, build and e2e**, on every pull request and
every push to `main`: `pnpm check`, `pnpm build`, then `pnpm test:e2e` against a throwaway Postgres, which also
applies every migration to an empty database.

- It has no secrets and no `ANTHROPIC_API_KEY`, so nothing in it can call Claude.
- When it fails after the end-to-end tests start, the Playwright report is attached to the run for 7 days.
- With `CI` set, `pnpm test:e2e` doesn't build the app, so run `pnpm build` first.
- Dokploy doesn't wait for it: a push to `main` deploys even if CI fails.

## Database

**Postgres** via **Drizzle ORM** (`pg` driver). Production uses the Postgres service on
Dokploy: set the app's `DATABASE_URL` to that service's _internal_ connection URL, so the
database never needs a public port.

Schema changes are migration files, generated and committed:

1. Edit the tables in `src/db/schema.ts` (camelCase in TypeScript, snake_case in SQL).
2. `pnpm db:generate --name <what_changed>` writes `drizzle/NNNN_<what_changed>.sql`.
   Read it — that SQL is exactly what will run in production.
3. Commit the SQL and `drizzle/meta/` together with the schema change.

The server applies pending migrations at startup (`src/instrumentation.ts`), behind a
Postgres advisory lock so instances deploying together don't race, and refuses to serve
if `DATABASE_URL` is missing or a migration fails. Never edit a migration that has
already shipped — add a new one.

## Inbound email

Travellers forward bookings to their own address for the trip,
`<trip>-<traveller>-<token>@celtivo.space`.
Cloudflare Email Routing's catch-all on `celtivo.space` hands every message to the Email
Worker in `workers/inbound-email/`, which saves the raw message to the `celtivo-inbound` R2
bucket (EU jurisdiction) and then calls `POST /api/inbound/email`. The design and its
reasoning are in [email-ingestion.md](./docs/product/email-ingestion.md).

**Locally**, with `INBOUND_EMAIL_SECRET` in `.env.local` and `pnpm dev` running:

```bash
pnpm inbound:send path/to/booking.eml ski-trip-2027-7hd2kq9x@celtivo.space
```

Your address is on the trip dashboard, once you've said who you are. The raw message is written to `.inbound/`
(gitignored) instead of R2.

**Deploying the Worker** (once, then again whenever `workers/inbound-email/` changes):

1. `pnpm wrangler login`
2. `pnpm inbound:deploy`
3. `pnpm wrangler secret put INBOUND_EMAIL_SECRET -c workers/inbound-email/wrangler.jsonc`
   — the same value as `INBOUND_EMAIL_SECRET` in the app's Dokploy environment.
4. In Cloudflare: celtivo.space → Email Routing → Routing rules → Catch-all → action **Send to
   a Worker** → `celtivo-inbound-email`.

The Worker also runs every 15 minutes to retry any message the app didn't acknowledge (it
leaves an `unacked/<key>` marker in the bucket). `pnpm wrangler tail celtivo-inbound-email`
streams its logs.

## Booking extraction

A job inside the app reads each forwarded email with Claude and saves every plan in it, of any kind,
to the trip's timeline. It starts with the server when `ANTHROPIC_API_KEY` is set; the endpoint
wakes it through Postgres `NOTIFY`, and it also polls every minute. Design:
[trip-page.md](./docs/product/trip-page.md) for what's read and stored,
[email-ingestion.md](./docs/product/email-ingestion.md#extract-phase-2b) for the job.

**Locally** it reads raw mail from `.inbound/` (where `pnpm inbound:send` writes).

To read a stored email again, for example after changing the prompt, use its `inbound_emails` id. The
running app does the reading, and the new items replace the old ones, except any that someone has edited or
deleted on the trip: those stay as they are. Each reading adds to the trip's AI
cost. Raw emails are deleted after 30 days and can't be read again after that.

```bash
pnpm inbound:reread 10c6d94c-b550-4975-82b1-fbd9562db4d5
```

The production image has no `pnpm`, so there run this SQL instead; the job picks it up within a minute:

```sql
update inbound_emails set status = 'received', attempts = 0, retry_at = null, locked_until = null, error = null
where id = '<email-id>' and status in ('extracted', 'ignored', 'failed');
```

`pnpm extract` runs the same extractor on emails, screenshots and text files. It uses no database, and
prints what each file yields, anything to check, and the cost:

```bash
pnpm extract fixtures/emails/*.eml     # fixtures/emails/ is gitignored: real bookings hold personal data
pnpm extract --destination "Málaga, Spain" --time-zone Europe/Madrid chat.txt screenshot.png
pnpm extract --together page-1.png page-2.png                            # one booking, several images
EXTRACTION_MODEL=claude-sonnet-5-5 pnpm extract fixtures/emails/ba.eml   # compare models
```

**Screenshots and pasted text** go through "Add something" on the trip page (`src/features/uploads/`). They
only need `ANTHROPIC_API_KEY`, are read during the upload request and are never stored. The uploader checks
the result before it reaches the trip. Design:
[trip-page.md](./docs/product/trip-page.md#how-an-upload-is-read).

**In production** the app reads raw mail from R2. Set these in Dokploy alongside
`ANTHROPIC_API_KEY`:

1. In Cloudflare: **R2 → Manage API tokens → Create API token**, permission **Object Read
   only**, applied to the `celtivo-inbound` bucket only.
2. `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` from the token.
3. `R2_ENDPOINT=https://<account-id>.eu.r2.cloudflarestorage.com` (the EU endpoint, because the
   bucket is in the EU jurisdiction; the account ID is on the R2 overview page).

**The trip page** is a day-by-day timeline led by what's on now and next, worked out in code (`src/features/trip-board/`).
It makes no Claude call. Design: [trip-page.md](./docs/product/trip-page.md#the-board).

**Editing and deleting** what's on the trip is in `src/features/item-editing/`. A deleted item keeps its row, with
`trip_items.deleted_at` set, so a query that lists items for people has to leave those out. Design:
[trip-page.md](./docs/product/trip-page.md#editing-and-deleting). "Looks right" on a "Check this" is there too:
[trip-page.md](./docs/product/trip-page.md#saying-it-looks-right).

**The trip chat** (`src/features/trip-chat/`) answers questions and changes the trip in people's own words. New items are saved at
once; edits and removals wait for a tap. The conversation is only in the browser. It needs `ANTHROPIC_API_KEY`. `TRIP_CHAT=off`
turns it off, and `TRIP_CHAT_MODEL` changes its model (default `claude-haiku-5-5`). Design: [trip-chat.md](./docs/product/trip-chat.md).

`pnpm chat` sends made-up messages about an invented trip to real Claude, and checks what comes back. **It costs money:** about 2¢ for
all of them once. Run it after changing the prompt or schema:

```bash
pnpm chat --runs 3 --budget 6          # stops before it has spent 6¢
pnpm chat --only skiing                # the messages with this in their name
pnpm chat --message "When do we land?" # one of your own
```

**Who each plan is for** is in `src/features/whos-on/`, with its rules in `trip-items/who.ts`. Only what people choose is
stored; the rest is worked out from the names on the booking. `changeWho` changes it inside a transaction. Design:
[trip-page.md](./docs/product/trip-page.md#whos-on-what).

**An open trip page** updates itself by polling `GET /api/trips/<slug>/status` (`src/features/trip-live/`).
Anything new shown on the page must be added to the query there. Design:
[trip-page.md](./docs/product/trip-page.md#keeping-an-open-page-up-to-date).

Optional: `EXTRACTION_MODEL` (default `claude-haiku-5-5`), `EXTRACTION_DAILY_AI_CAP` (default
50 Claude calls per trip per day, for emails and uploads together), `EXTRACTION_JOB=off` (stops reading
emails). Each email's outcome and error are on its `inbound_emails` row, every Claude call and its cost is in
`ai_calls`, and the server log follows each email step by step.

## Debugging with logs

The server logs one line per event, as `event key=value` (`src/lib/log.ts`). In production they're in Dokploy,
under the app's **Logs**. Search for a trip's id to see everything that happened to it, in order:

```
trip.created req=611dfa3c trip=9f27… travellers=2 has=name,destination
upload.started req=91c8… trip=9f27… upload=49b3… kind=text chars=17 max_calls=2
claude.call req=91c8… trip=9f27… upload=49b3… reading=text in=4210 out=890 cost=0.000866 ms=5120 stop=end_turn
item.read req=91c8… trip=9f27… upload=49b3… category=stay has=provider,location,start lacks=end issues=end
upload.confirmed req=7245… trip=9f27… upload=49b3… read=1 added=1 edited=endsLocal
item.added req=7245… trip=9f27… upload=49b3… item=7c5d… category=stay
item.edited req=c01a… trip=9f27… item=7c5d… traveller=51e0… edited=startsLocal
chat.answered req=e2b8… trip=9f27… chat=a41c… chars=51 calls=1 added=1 duplicates=0 problems=0 ms=1840
```

- **Finding the id:** logs never hold the trip's link, because it opens the trip. Look it up with
  `select id from trips where slug = '<the last part of the link>'`.
- **Ids:** `trip`, `upload`, `email`, `item` and `traveller` are database ids. `chat` is one message, and is `source_chat_id` on what it added. `req` ties together the lines of
  one request, and `request` on a `claude.call` is Anthropic's request id. Email read by the job has no `req`.
- **Events:** `request` closes every request that changes something, with its status and, if it was turned down,
  `refused`. The rest are named after what they're about: `trip.*`, `traveller.*`, `upload.*`, `email.*`,
  `item.*`, `who.*`, `chat.*`, `claude.*`, `page.viewed`. `app.started` lists the settings in use.
- **Problems:** search for `level=warn` or `level=error`.
- **Not logged:** health checks, and polling by open pages unless it fails.
- **Lost on redeploy:** Dokploy shows only the running container's logs.
- **The Email Worker** logs to Cloudflare, with the same `key` as the app's `email.received`.

`LOG_CONTENT=on` adds what items say: titles, dates, places and values that failed a check. References, private
details and prices are hidden in them, as on the trip page, but that can miss one. **Turn it off before anyone
else uses the app.**

When adding a line: log ids and field names, never a slug, address, token or an error's message (use
`describeError`), and log a database change only once its transaction has committed.

## Claude Code

`.claude/` holds settings shared by everyone using [Claude Code](https://code.claude.com/docs) here:

- **`settings.json`** lets the checks (`pnpm check` and its parts, `pnpm format`) and reading Dokploy logs run without
  asking. Changing anything in Dokploy, and scripts that call Claude's API, ask first.
- **`hooks/format.mjs`** runs Prettier on each file Claude edits.
- **`/investigate-trip <link, slug or id>`** compares a production trip's logs with its stored rows and
  explains what happened. It only reads.

Personal overrides go in `.claude/settings.local.json` (gitignored).

## Stack

- **Next.js 16** (App Router, React 19, TypeScript, Cache Components) — read the
  bundled docs in `node_modules/next/dist/docs/` before relying on older patterns.
- **Tailwind CSS v4** with the Celtivo tokens in `src/app/globals.css`.
- **shadcn/ui conventions** on **Radix** primitives (`radix-ui`), `cva` for variants,
  `cn()` in `src/lib/utils.ts`. `pnpm dlx shadcn@latest add <component>` drops new
  components into `src/components/ui`, already themed.
- **Phosphor icons** (`@phosphor-icons/react`), as the design system specifies.
- **TanStack Query** for server state, **Zustand** for small shared client state.
- **React Hook Form + Zod** for forms; schemas are shared with API route handlers.
- **Drizzle ORM + drizzle-kit** on Postgres — see [Database](#database).
- **Vitest + Testing Library** for unit tests, **Playwright** for end-to-end.

## Layout

```
src/
  app/                 routes only — keep these thin
    (marketing)/       public pages (landing)
    trips/new/         create-trip screen
    api/trips/         route handlers, uploads included
  db/                  Drizzle client, table definitions, migration runner
  components/
    ui/                design-system primitives (Button, Input, Tag, Field, …)
    brand/             Logo
  features/<feature>/  everything for one product area: components, schema,
                       api hooks, stores, tests
  lib/                 framework-agnostic helpers
drizzle/               generated SQL migrations (committed)
workers/inbound-email/ Cloudflare Email Worker for trip mail (deployed separately)
scripts/               one-off and dev scripts, run with plain `node`
e2e/                   Playwright specs
```

New product areas go in `src/features/<name>/`; routes in `src/app/` import from there.

## Design

One look everywhere, taken from the trip page: rounded blocks of strong colour on a dark ground. Rules
worth keeping:

- Take every colour from the tokens in `globals.css`, never a raw hex. The page is `ink`
  (`page-ground`); reading and forms go on `neutral-100`; quieter blocks are `ink-raised`.
- Each kind of plan has its own `trip-*` colour. Yellow (`trip-other`) is also the next thing to do, so
  keep it for the main action.
- A dashed border means something is missing, or still to come.
- One typeface, Bricolage Grotesque. Big statements use `headline` (weight 800). The more a thing
  matters now, the bigger it is.
- Large blocks have a 30px radius and sit 8px apart. Buttons and links are at least 44px tall.
- The landing page's example trips (`features/marketing/example-trips.ts`) are made up, and drawn by the
  real board, so they change with it.

## Product and roadmap

Where Celtivo is going and the order it gets built in: [docs/product/](./docs/product/) —
start with [direction.md](./docs/product/direction.md) and
[roadmap.md](./docs/product/roadmap.md).

## Not built yet

- Auth — anyone can create a trip, and anyone with its link can pick any traveller's name, edit the
  list, and edit or delete any item. Until then, the
  extraction job reads mail from any sender who has a trip or traveller address.
- `/sign-in` and `/support` (currently fall through to the 404 page).
