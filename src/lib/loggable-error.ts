/**
 * An error whose message we wrote ourselves and that quotes nothing a traveller sent or Claude read,
 * so it can go in the logs as it is. Other errors are logged by kind only (see `describeError`).
 */
export class LoggableError extends Error {}
