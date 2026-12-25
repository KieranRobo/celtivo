import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";

import { FAKE_HOST } from "../scripts/fake-claude/env";
import { startFakeClaude } from "../scripts/fake-claude/server";
import { FAKE_CLAUDE_PORT, FAKE_R2_PORT } from "./settings";

/** Playwright's global setup. Returns what stops them again. */
export default async function startFakes() {
  const servers = [await startFakeClaude(FAKE_CLAUDE_PORT, { log: () => {} }), await startFakeR2()];
  return () => servers.forEach((server) => server.close());
}

/** Serves the raw emails that `pnpm inbound:send` leaves in .inbound/. */
async function startFakeR2() {
  const server = createServer(async (request, response) => {
    // Only keys as the Email Worker makes them, so nothing else on the disk can be asked for.
    const key = /^\/celtivo-inbound\/(inbound\/[\d-]+\/[\da-f-]+\.eml)$/.exec(
      request.url ?? "",
    )?.[1];
    const raw = key && (await readFile(path.join(".inbound", key)).catch(() => null));
    response.writeHead(raw ? 200 : 404).end(raw || undefined);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(FAKE_R2_PORT, FAKE_HOST, resolve);
  });
  return server;
}
