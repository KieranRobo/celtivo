@AGENTS.md

# Celtivo

Product direction and the build plan live in `docs/product/`:

- `direction.md` — what Celtivo is, why the first feature is the email-forwarding trip board,
  principles, deferred ideas, and the decision log.
- `roadmap.md` — phases with scope, done-when criteria and open questions. Work is scoped one
  phase (or part of one) per session.
- `email-ingestion.md` — design notes for the forwarding pipeline: architecture, extraction,
  AI cost, privacy and security.
- `trip-page.md` — design for storing any kind of trip item and the AI-composed trip page: schemas,
  prompts, test results.

Before scoping or building a feature, read its phase in the roadmap and the docs it links. When a
decision is made or a phase moves on, update these docs in the same change.

`README.md` covers scripts, the stack, the source layout and the design rules.

## Database access

`psql service=celtivo -w -c "…"` queries the hosted Postgres as a superuser. The connection is in
`~/.pg_service.conf` and `~/.pgpass`, outside the repo: never commit those details.

- Default to read-only: `PGOPTIONS='-c default_transaction_read_only=on' psql service=celtivo -w -c "…"`.
- Ask before any write, and show the SQL first. Schema changes go through migrations, never by hand.
- It holds real people's data. Select only the columns needed, and avoid references, `private_details`,
  prices, tokens and `trip_uploads.result` unless the task needs them.
