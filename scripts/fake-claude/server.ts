import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

import { answerChat } from "./chat.ts";
import { FAKE_API_KEY, FAKE_HOST } from "./env.ts";
import { readSource, type FakeImage, type FakeSource } from "./read.ts";

// A stand-in for Anthropic's Messages API, just enough of it for the calls this app makes. The app's
// own SDK client talks to it over HTTP, so nothing in the app knows the difference.

const SLOW_MS = 5_000;

type Block =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };
type Request = {
  model: string;
  messages: { role: string; content: string | Block[] }[];
  output_config?: { format?: { schema?: { properties?: object } } };
};
type Reply = { status: number; body: object; note: string };

/** Starts the fake on this machine only. Rejects if the port is taken. */
export async function startFakeClaude(
  port: number,
  { log = console.info, slowMs = SLOW_MS } = {},
): Promise<Server> {
  const server = createServer(async (request, response) => {
    const send = (status: number, body: object) => {
      response.writeHead(status, {
        "content-type": "application/json",
        "request-id": "req_fake",
      });
      response.end(JSON.stringify(body));
    };
    try {
      const { pathname } = new URL(request.url ?? "/", "http://localhost");
      if (pathname === "/health") return send(200, { fake: true });
      if (request.method !== "POST" || pathname !== "/v1/messages") {
        return send(404, failure("not_found_error", "The fake only has POST /v1/messages"));
      }
      // A real key here means something is set up wrongly, so stop rather than carry on.
      if (request.headers["x-api-key"] !== FAKE_API_KEY) {
        return send(401, failure("authentication_error", "The fake only takes its own dummy key"));
      }
      const { status, body, note } = await reply(JSON.parse(await bodyOf(request)), slowMs);
      log(`fake-claude ${status} ${note}`);
      send(status, body);
    } catch (error) {
      console.error("fake-claude couldn't answer", error);
      send(400, failure("invalid_request_error", "The fake couldn't read this request"));
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, FAKE_HOST, resolve);
  });
  return server;
}

async function reply(request: Request, slowMs: number): Promise<Reply> {
  const content = request.messages.flatMap(({ content }) =>
    typeof content === "string" ? [{ type: "text" as const, text: content }] : content,
  );
  const prompt = content.flatMap((block) => (block.type === "text" ? block.text : [])).join("\n");
  const schema = request.output_config?.format?.schema?.properties ?? {};

  if ("changes" in schema) return replyToChat(request, prompt, slowMs);
  if (!("parts" in schema)) {
    return {
      status: 400,
      body: failure("invalid_request_error", "The fake doesn't know this output schema"),
      note: "unknown schema: teach scripts/fake-claude about it",
    };
  }

  if (/\[fake:slow\]/i.test(prompt)) await wait(slowMs);
  const reading = readSource(sourceOf(content, prompt));
  switch (reading.result) {
    case "error":
      return {
        status: reading.status,
        body: failure("api_error", `Fake error ${reading.status}`),
        note: "error, as asked",
      };
    case "refusal":
      return message(request, prompt, null, "refusal, as asked");
    case "answer": {
      const { flights, items } = reading.answer;
      return message(request, prompt, reading.answer, `${flights.length + items.length} item(s)`);
    }
  }
}

async function replyToChat(request: Request, prompt: string, slowMs: number): Promise<Reply> {
  if (/\[fake:slow\]/i.test(prompt)) await wait(slowMs);
  const reading = answerChat(prompt, request.messages.length > 1);
  switch (reading.result) {
    case "error":
      return { status: 500, body: failure("api_error", "Fake error 500"), note: "error, as asked" };
    case "refusal":
      return message(request, prompt, null, "refusal, as asked");
    case "answer":
      return message(request, prompt, reading.answer, `${reading.answer.changes.length} change(s)`);
  }
}

/** Picks the source out of the app's prompt (`userContent` in features/extraction/items/prompt.ts). */
function sourceOf(content: Block[], prompt: string): FakeSource {
  const images = content.flatMap((block) =>
    block.type === "image" ? [imageSize(Buffer.from(block.source.data, "base64"))] : [],
  );
  const today =
    /<uploaded>(\d{4}-\d{2}-\d{2})/.exec(prompt)?.[1] ??
    // Swedish dates are ISO 8601. An email's own date would leave a saved sample in the past.
    new Date().toLocaleDateString("sv-SE");
  const email = /<email>\nSubject: (.*)\nFrom: .*\nSent: .*\n([\s\S]*)<\/email>/.exec(prompt);
  if (email) return { subject: email[1], text: email[2], today };
  return { text: /<text>\n([\s\S]*)\n<\/text>/.exec(prompt)?.[1] ?? "", images, today };
}

/** An answer as the API sends it, or a refusal when there's none. */
function message(request: Request, prompt: string, answer: object | null, note: string): Reply {
  const text = answer ? JSON.stringify(answer) : "";
  const images = request.messages.flatMap(({ content }) =>
    typeof content === "string" ? [] : content.filter((block) => block.type === "image"),
  );
  return {
    status: 200,
    note,
    body: {
      id: `msg_fake_${createHash("sha256").update(prompt).digest("hex").slice(0, 16)}`,
      type: "message",
      role: "assistant",
      model: request.model,
      content: answer ? [{ type: "text", text }] : [],
      stop_reason: answer ? "end_turn" : "refusal",
      stop_sequence: null,
      stop_details: answer ? null : { type: "refusal", category: null, explanation: null },
      // Roughly what the real thing would count, so the page's AI cost has something to show.
      usage: {
        input_tokens: Math.ceil(prompt.length / 4) + images.length * 1_500,
        output_tokens: Math.ceil(text.length / 4),
      },
    },
  };
}

const failure = (type: string, message: string) => ({ type: "error", error: { type, message } });

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

/** A PNG's or JPEG's size in pixels, from its header. */
export function imageSize(data: Buffer): FakeImage {
  if (data.length >= 24 && data.toString("latin1", 1, 4) === "PNG") {
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  }
  if (data.length < 4 || data.readUInt16BE(0) !== 0xffd8) return null;
  let at = 2;
  while (at + 9 <= data.length) {
    const marker = data[at + 1];
    // The frame header, whichever kind of JPEG it is. C4, C8 and CC are other things.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: data.readUInt16BE(at + 5), width: data.readUInt16BE(at + 7) };
    }
    at += 2 + data.readUInt16BE(at + 2);
  }
  return null;
}
