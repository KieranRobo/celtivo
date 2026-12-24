// Runs once when a server instance starts, before it takes requests.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local for local dev.");
  }
  const { runMigrations } = await import("./db/migrate");
  await runMigrations();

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
