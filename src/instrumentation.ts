import type { Instrumentation } from "next";

// Runs once when a server instance starts, before it takes requests.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local for local dev.");
  }
  const { runMigrations } = await import("./db/migrate");
  const started = Date.now();
  await runMigrations();

  const { isContentLogged, log } = await import("./lib/log");
  const { env } = process;
  log.info("app.started", {
    migrations_ms: Date.now() - started,
    extraction_model: env.EXTRACTION_MODEL || "default",
    daily_ai_cap: env.EXTRACTION_DAILY_AI_CAP || "default",
    claude_key: Boolean(env.ANTHROPIC_API_KEY),
    inbound_secret: Boolean(env.INBOUND_EMAIL_SECRET),
    email_job: env.EXTRACTION_JOB !== "off",
    content_logged: isContentLogged(),
  });

  // Clears uploads nobody confirmed (features/uploads/cleanup.ts).
  const { startUploadCleanup } = await import("./features/uploads/cleanup");
  startUploadCleanup();

  // Reads forwarded emails into trip items in the background (features/extraction/job.ts).
  if (process.env.EXTRACTION_JOB !== "off") {
    const { startExtractionJob } = await import("./features/extraction/job");
    startExtractionJob();

    // Arranges trip pages (features/trip-page/job.ts). Apart from the emails, so neither waits for the
    // other, and uploads get a page even where email storage isn't set up.
    const { startPageStep } = await import("./features/trip-page/job");
    startPageStep();
  }
}

/**
 * Errors while rendering a page. Next prints these itself; this adds a line that can be searched for.
 * It names the route, not the path, because a trip's path opens the trip.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { describeError, log } = await import("./lib/log");
  const digest = (error as { digest?: unknown } | null)?.digest;
  log.error("render.error", {
    method: request.method,
    route: context.routePath,
    error: describeError(error),
    digest: typeof digest === "string" ? digest : null,
  });
};
