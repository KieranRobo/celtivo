import { AsyncLocalStorage } from "node:async_hooks";

import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

import { LoggableError } from "./loggable-error";

// The server's log: one line per event, as `event key=value`, so one trip or upload can be followed by
// searching for its id. How to read it is in the README ("Debugging with logs").
//
// Never log a trip's slug, a forwarding address, a token, a booking reference, a private detail, a price
// or an error's own message. The slug opens the trip, and messages can quote what was being saved.

type Value = string | number | boolean | null | undefined | string[];
export type Fields = Record<string, Value>;

const context = new AsyncLocalStorage<Fields>();

/** Adds fields to every line logged while `run` is working, on top of any already there. */
export const withLog = <T>(fields: Fields, run: () => T): T =>
  context.run({ ...context.getStore(), ...fields }, run);

/** Adds fields to the rest of the current `withLog`, for what's only known part of the way through. */
export function tagLog(fields: Fields) {
  const current = context.getStore();
  if (current) Object.assign(current, fields);
}

/** LOG_CONTENT=on adds titles, dates, places and values that failed a check. For testing only. */
export const isContentLogged = () => process.env.LOG_CONTENT === "on";

/** `content` is only logged with LOG_CONTENT=on. Hide any private values in it first. */
type Write = (event: string, fields?: Fields, content?: Fields) => void;

const writer =
  (level: "info" | "warn" | "error"): Write =>
  (event, fields, content) =>
    console[level](
      formatLine(event, {
        level: level === "info" ? null : level,
        ...context.getStore(),
        ...fields,
        ...(isContentLogged() ? content : null),
      }),
    );

export const log = { info: writer("info"), warn: writer("warn"), error: writer("error") };

const MAX_VALUE_CHARS = 300;

/** Leaves out empty values. Anything but a plain word is quoted, so a value can't fake a line. */
export function formatLine(event: string, fields: Fields): string {
  const pairs = Object.entries(fields).flatMap(([key, value]) => {
    const text = Array.isArray(value) ? value.join(",") : String(value ?? "");
    if (!text) return [];
    const short = text.length > MAX_VALUE_CHARS ? `${text.slice(0, MAX_VALUE_CHARS)}…` : text;
    return `${key}=${/^[\w.,:/$+@-]+$/.test(short) ? short : JSON.stringify(short)}`;
  });
  return [event, ...pairs].join(" ");
}

/** Enough to find an error's cause, without its message unless we know that's safe. */
export function describeError(error: unknown): string {
  if (error instanceof LoggableError) return error.message;
  if (error instanceof Anthropic.APIError) {
    return `Claude API ${error.status ?? "connection error"}, request ${error.requestID ?? "unknown"}`;
  }
  if (error instanceof z.ZodError) {
    const issues = error.issues.slice(0, 3).map(({ path, code }) => `${path.join(".")} ${code}`);
    return `ZodError: ${issues.join("; ")}`;
  }
  if (!(error instanceof Error)) return "something that isn't an Error was thrown";

  // Drizzle wraps the database's error, which names the rule that was broken.
  const { code, constraint } = { ...(error.cause as object), ...error } as Record<string, unknown>;
  const frame = /^\s+at (.+)$/m.exec(error.stack ?? "")?.[1];
  return [
    error.name,
    typeof code === "string" && `code ${code}`,
    typeof constraint === "string" && `constraint ${constraint}`,
    frame && `at ${frame}`,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Wraps a route handler so that each request logs a line when it ends, with whatever `tagLog` added.
 * An error becomes a plain 500 here, because Next would log it with the values being saved.
 *
 * `quiet` is for routes that open pages poll: only requests that fail are logged.
 */
export function logged<Args extends [Request, ...unknown[]]>(
  route: string,
  handle: (...args: Args) => Promise<Response>,
  { quiet = false } = {},
) {
  return (...args: Args): Promise<Response> =>
    withLog({ req: crypto.randomUUID().slice(0, 8) }, async () => {
      const started = Date.now();
      let response: Response;
      try {
        response = await handle(...args);
      } catch (error) {
        tagLog({ error: describeError(error) });
        response = Response.json({ error: "server-error" }, { status: 500 });
      }
      const { status } = response;
      if (!quiet || status >= 400) {
        const write = status >= 500 ? log.error : status >= 400 ? log.warn : log.info;
        write("request", { route, status, ms: Date.now() - started });
      }
      return response;
    });
}
