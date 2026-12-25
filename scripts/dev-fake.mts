// Runs the whole app on this machine with a fake Claude, so nothing costs money:
//
//   pnpm dev:fake
//
// Starts Postgres if it isn't running, the fake Claude and `next dev`, and fills a database of its own
// with sample trips. PORT, FAKE_CLAUDE_PORT and FAKE_DATABASE_URL change where. See the README,
// "Running without Claude".

import { spawn, spawnSync } from "node:child_process";
import { connect } from "node:net";
import path from "node:path";

import { Client } from "pg";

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
  // The app's database pool reads DATABASE_URL as soon as it's imported.
  Object.assign(process.env, env);
  const { runMigrations } = await import("@/db/migrate");
  const { seedSampleTrips } = await import("./fake-claude/seed.ts");
  const { pool } = await import("@/db");
  await runMigrations();
  const trips = await seedSampleTrips();
  await pool.end();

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

/** Uses whatever is listening already, and otherwise starts the one in docker-compose.yml. */
async function startPostgres(databaseUrl: string) {
  if (await isListening(databaseUrl)) return;
  if (databaseUrl !== DEFAULT_DATABASE_URL) {
    throw new Error("Nothing is listening at FAKE_DATABASE_URL. Start that Postgres first.");
  }
  console.log("Starting Postgres…");
  const { status } = spawnSync("docker", ["compose", "up", "-d", "--wait", "db"], {
    stdio: "inherit",
  });
  if (status !== 0) throw new Error("Couldn't start Postgres. Is Docker running?");
}

function isListening(databaseUrl: string): Promise<boolean> {
  const { hostname, port } = new URL(databaseUrl);
  return new Promise((resolve) => {
    const socket = connect(Number(port || 5432), hostname.replace(/^\[|\]$/g, ""));
    const finish = (isUp: boolean) => {
      socket.destroy();
      resolve(isUp);
    };
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

async function createDatabase(databaseUrl: string) {
  const server = new URL(databaseUrl);
  const name = server.pathname.slice(1);
  server.pathname = "/postgres";
  const client = new Client({ connectionString: server.href });
  await client.connect();
  try {
    const found = await client.query("select 1 from pg_database where datname = $1", [name]);
    // assertFakeDatabase allows only lower-case letters, digits and "_".
    if (found.rowCount === 0)
      await client.query(`create database ${client.escapeIdentifier(name)}`);
  } finally {
    await client.end();
  }
}

function fail(error: unknown) {
  console.error(error instanceof Error ? `\n${error.message}` : error);
  process.exit(1);
}

await main().catch(fail);
