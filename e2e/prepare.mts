// Makes the end-to-end tests' database, before Playwright starts the app: `pnpm test:e2e` runs this.

import { createDatabase, fillDatabase, startPostgres } from "../scripts/fake-claude/database.ts";
import { e2eEnv } from "./settings.ts";

const env = e2eEnv();
await startPostgres(env.DATABASE_URL);
await createDatabase(env.DATABASE_URL, { isFresh: true });
Object.assign(process.env, env);
await fillDatabase();
