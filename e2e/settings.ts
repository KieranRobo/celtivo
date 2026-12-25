import { assertFakeEnv, FAKE_HOST, fakeEnv, portFrom } from "../scripts/fake-claude/env";

// Where the end-to-end tests run. Everything is on this machine: the production build of the app, a
// fake Claude, a fake of R2 (where a production build reads raw emails from) and a database that's
// emptied on every run.

export const PORT = portFrom(process.env.E2E_PORT, 3100);
export const FAKE_CLAUDE_PORT = PORT + 1;
export const FAKE_R2_PORT = PORT + 2;
export const APP_URL = `http://localhost:${PORT}`;

/** The app's settings, which win over .env.local. Throws if any could reach something real. */
export function e2eEnv() {
  const databaseUrl =
    process.env.E2E_DATABASE_URL || "postgres://celtivo:celtivo@localhost:5432/celtivo_e2e_fake";
  // `pnpm dev:fake` has a "_fake" database too, and what's in that one is worth keeping.
  if (!databaseUrl.endsWith("_e2e_fake")) {
    throw new Error("E2E_DATABASE_URL's name must end in _e2e_fake: the tests empty it.");
  }
  const env = {
    ...fakeEnv({ fakePort: FAKE_CLAUDE_PORT, databaseUrl }),
    R2_ENDPOINT: `http://${FAKE_HOST}:${FAKE_R2_PORT}`,
    R2_BUCKET: "celtivo-inbound",
    R2_ACCESS_KEY_ID: "fake",
    R2_SECRET_ACCESS_KEY: "fake",
  };
  assertFakeEnv(env);
  return env;
}
