// @vitest-environment node
import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { describeError, formatLine, log, logged, tagLog, withLog } from "./log";
import { LoggableError } from "./loggable-error";

const lines: string[] = [];
beforeEach(() => {
  lines.length = 0;
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((line: string) => void lines.push(line));
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("formatLine", () => {
  it("leaves out what's empty and quotes what isn't a plain word", () => {
    expect(
      formatLine("item.read", { a: null, b: undefined, c: "", d: [], items: 0, has: ["x", "y"] }),
    ).toBe("item.read items=0 has=x,y");
    expect(formatLine("a", { title: 'Hotel "Sol"' })).toBe('a title="Hotel \\"Sol\\""');
  });

  it("keeps a value with a line break on one line", () => {
    expect(formatLine("a", { title: "x\nrequest status=200" })).not.toContain("\n");
  });
});

describe("log", () => {
  it("adds the context to every line, including what's learnt on the way", async () => {
    await withLog({ trip: "t1" }, async () => {
      await withLog({ upload: "u1" }, async () => {
        await Promise.resolve();
        tagLog({ calls: 2 });
        log.info("inner");
      });
      log.warn("outer");
    });
    log.info("outside");
    expect(lines).toEqual([
      "inner trip=t1 upload=u1 calls=2",
      "outer level=warn trip=t1",
      "outside",
    ]);
  });

  it("logs content only when asked to", () => {
    log.info("item.read", { category: "stay" }, { title: "Sol" });
    vi.stubEnv("LOG_CONTENT", "on");
    log.info("item.read", { category: "stay" }, { title: "Sol" });
    expect(lines).toEqual(["item.read category=stay", "item.read category=stay title=Sol"]);
  });
});

describe("describeError", () => {
  it("names a database error without the values it quotes", () => {
    const cause = Object.assign(new Error("Key (name)=(Sam)"), { code: "23505", constraint: "u" });
    const text = describeError(new Error("Failed query … params: Sam,7hd2kq9x", { cause }));
    expect(text).toMatch(/^Error, code 23505, constraint u, at /);
    expect(text).not.toMatch(/Sam|7hd2kq9x/);
  });

  it("says where Claude's answer was wrong, not what it said", () => {
    const { error } = z.object({ kind: z.enum(["a"]) }).safeParse({ kind: "door code 7714" });
    expect(describeError(error)).toBe("ZodError: kind invalid_value");
    const notJson = (() => {
      try {
        return JSON.parse("door code 7714");
      } catch (error) {
        return error;
      }
    })();
    expect(describeError(notJson)).toMatch(/^SyntaxError/);
    expect(describeError(notJson)).not.toContain("door");
  });

  it("keeps our own messages, and Claude's request id", () => {
    expect(describeError(new LoggableError("R2 answered 403"))).toBe("R2 answered 403");
    const headers = new Headers({ "request-id": "req_1" });
    expect(describeError(Anthropic.APIError.generate(529, {}, "secret", headers))).toBe(
      "Claude API 529, request req_1",
    );
  });
});

describe("logged", () => {
  const request = new Request("http://localhost/api/trips");

  it("logs a request with what the handler added", async () => {
    await logged("POST /api/trips", async () => {
      tagLog({ trip: "t1" });
      return new Response(null, { status: 201 });
    })(request);
    expect(lines).toEqual([
      expect.stringMatching(
        /^request req=\w{8} trip=t1 route="POST \/api\/trips" status=201 ms=\d+$/,
      ),
    ]);
  });

  it("answers 500 to an error, and never logs its message", async () => {
    const response = await logged("POST /api/trips", async () => {
      throw new Error("params: 7hd2kq9x");
    })(request);
    expect(response.status).toBe(500);
    expect(lines[0]).toContain("level=error");
    expect(lines[0]).not.toContain("7hd2kq9x");
  });

  it("logs a polled route only when it fails", async () => {
    await logged("GET", async () => new Response(), { quiet: true })(request);
    expect(lines).toEqual([]);
    await logged("GET", async () => new Response(null, { status: 404 }), { quiet: true })(request);
    expect(lines).toHaveLength(1);
  });
});
