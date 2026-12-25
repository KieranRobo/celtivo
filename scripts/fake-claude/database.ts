import { spawnSync } from "node:child_process";
import { connect } from "node:net";

import { Client } from "pg";

import { assertFakeDatabase, DEFAULT_DATABASE_URL } from "./env.ts";

/** Uses whatever is listening already, and otherwise starts the one in docker-compose.yml. */
export async function startPostgres(databaseUrl: string) {
  if (await isListening(databaseUrl)) return;
  if (new URL(databaseUrl).host !== new URL(DEFAULT_DATABASE_URL).host) {
    throw new Error(`Nothing is listening at ${new URL(databaseUrl).host}. Start Postgres first.`);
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

/** Creates the database if it isn't there. `isFresh` throws away one that is. */
export async function createDatabase(databaseUrl: string, { isFresh = false } = {}) {
  assertFakeDatabase(databaseUrl);
  const server = new URL(databaseUrl);
  const name = server.pathname.slice(1);
  server.pathname = "/postgres";
  const client = new Client({ connectionString: server.href });
  await client.connect();
  try {
    const quoted = client.escapeIdentifier(name);
    if (isFresh) await client.query(`drop database if exists ${quoted} with (force)`);
    const found = await client.query("select 1 from pg_database where datname = $1", [name]);
    if (found.rowCount === 0) await client.query(`create database ${quoted}`);
  } finally {
    await client.end();
  }
}

/** Migrates the database in DATABASE_URL and adds the sample trips. */
export async function fillDatabase() {
  // The app's database pool reads DATABASE_URL as soon as it's imported.
  const { pool } = await import("@/db");
  const { runMigrations } = await import("@/db/migrate");
  const { seedSampleTrips } = await import("./seed.ts");
  await runMigrations();
  const trips = await seedSampleTrips();
  await pool.end();
  return trips;
}
