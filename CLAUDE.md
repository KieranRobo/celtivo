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
- `trip-chat.md` — asking about and changing a trip by chat: design, live test results, costs.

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

## Production logs

When investigating how the deployed app behaved, read its logs with the Dokploy MCP
(`application-readLogs`). Celtivo is the application named "Main App" (`celtivo-frontend-…`);
"Main Website" is a different project. To look into one trip, use the `investigate-trip` skill.

- Start from the trip's id (look it up from its slug in the database) and `search` for it. The events are
  explained in the README under "Debugging with logs".
- Use `since` (e.g. `1h`) and a high `tail`: the default is only 100 lines. Logs from before the last
  deploy are gone.
- Only read. Ask before any Dokploy call that changes something: deploy, redeploy, reload, stop,
  start, delete, or saving environment or settings.
- `application-one` may return environment variables, so avoid it unless needed and never repeat secrets.
- Logs say what happened; the database says what was stored. Use both, matching on ids.
- The Email Worker's logs are in Cloudflare, not Dokploy: `pnpm wrangler tail celtivo-inbound-email`
  (live only).
