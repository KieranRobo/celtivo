// Runs only the fake Claude, for tests that start the app themselves:
//
//   pnpm fake:claude                         on port 4010, or FAKE_CLAUDE_PORT
//
// Prints the variables the app needs. GET /health answers once it's up.

import { DEFAULT_FAKE_PORT, FAKE_API_KEY, FAKE_HOST, portFrom } from "./fake-claude/env.ts";
import { startFakeClaude } from "./fake-claude/server.ts";

const port = portFrom(process.env.FAKE_CLAUDE_PORT, DEFAULT_FAKE_PORT);
await startFakeClaude(port);
console.log(`Fake Claude is up. Start the app with:

  ANTHROPIC_BASE_URL=http://${FAKE_HOST}:${port}
  ANTHROPIC_API_KEY=${FAKE_API_KEY}
`);
