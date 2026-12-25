import { describeError, log } from "@/lib/log";

import { clearOldResults, failInterrupted } from "./repository";

const EVERY_MS = 10 * 60_000;

/** Clears results nobody confirmed, and ends reads a restart cut off: now, then every 10 minutes. */
export function startUploadCleanup() {
  const run = async () => {
    try {
      await failInterrupted();
      await clearOldResults();
    } catch (error) {
      log.error("upload.cleanup_failed", { error: describeError(error) });
    }
  };
  setInterval(run, EVERY_MS).unref();
  void run();
}
