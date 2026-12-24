// Reads a stored email again, replacing the items it produced before:
//
//   pnpm inbound:reread <email-id> [more ids …]
//
// The id is the email's row in inbound_emails (`pnpm db:studio`, or the server log). This only
// queues it, in the DATABASE_URL database: the running app's extraction job does the reading, so
// the daily cap, retries and cost log all apply. It costs another Claude call, which adds to the
// trip's AI cost. Raw emails are deleted after 30 days, and can't be read again after that.

import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

const ids = process.argv.slice(2);
if (
  ids.length === 0 ||
  !ids.every((id) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
) {
  console.error("Usage: pnpm inbound:reread <email-id> [more ids …]");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Add it to .env.local (see .env.example).");
  process.exit(1);
}

// Imported here because the pool reads DATABASE_URL as soon as it loads.
const { queueReread } = await import("@/features/inbound/repository");

let failures = 0;
for (const id of ids) {
  const outcome = await queueReread(id);
  if (outcome === "not-found") failures++;
  console.log(`${id}: ${outcome}`);
}
process.exit(failures > 0 ? 1 : 0);
