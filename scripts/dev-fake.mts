// Runs the whole app on this machine with a fake Claude, so nothing costs money:
//
//   pnpm dev:fake
//
// Starts Postgres if it isn't running, the fake Claude and `next dev`, and fills a database of its own
// with sample trips. PORT, FAKE_CLAUDE_PORT and FAKE_DATABASE_URL change where. See the README,
// "Running without Claude".

import { spawn } from "node:child_process";
import path from "node:path";

import { createDatabase, fillDatabase, startPostgres } from "./fake-claude/database.ts";
import {
  assertFakeDatabase,
  assertFakeEnv,
  DEFAULT_DATABASE_URL,
  DEFAULT_FAKE_PORT,
  fakeEnv,
  portFrom,
} from "./fake-claude/env.ts";
import { startFakeClaude } from "./fake-claude/server.ts";

const SAMPLE_EMAIL = "scripts/fake-claude/samples/booking.eml";

async function main() {
  const port = portFrom(process.env.PORT, 3000);
  const fakePort = portFrom(process.env.FAKE_CLAUDE_PORT, DEFAULT_FAKE_PORT);
  const databaseUrl = process.env.FAKE_DATABASE_URL || DEFAULT_DATABASE_URL;
  assertFakeDatabase(databaseUrl);

  await startFakeClaude(fakePort).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EADDRINUSE") throw error;
    throw new Error(`Port ${fakePort} is taken. Set FAKE_CLAUDE_PORT to use another.`);
  });
  await startPostgres(databaseUrl);
  await createDatabase(databaseUrl);

  const env = { ...process.env, ...fakeEnv({ fakePort, databaseUrl }) };
  assertFakeEnv(env);
  Object.assign(process.env, env);
  const trips = await fillDatabase();

  const app = `http://localhost:${port}`;
  const { address } = trips[0];
  console.log(`
Fake Claude on port ${fakePort}: nothing here costs money.

${trips.map(({ name, slug }) => `  ${name.padEnd(15)}${app}/trip/${slug}`).join("\n")}

Forward the sample email to the empty trip:

  INBOUND_EMAIL_SECRET=${env.INBOUND_EMAIL_SECRET} APP_URL=${app} pnpm inbound:send ${SAMPLE_EMAIL} ${address}
`);

  const next = spawn(path.join("node_modules", ".bin", "next"), ["dev", "--port", String(port)], {
    stdio: "inherit",
    env,
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => next.kill(signal));
  next.on("error", fail);
  next.on("exit", (code) => process.exit(code ?? 0));
}

function fail(error: unknown) {
  console.error(error instanceof Error ? `\n${error.message}` : error);
  process.exit(1);
}

await main().catch(fail);
