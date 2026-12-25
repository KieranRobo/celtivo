// Tries the trip chat's prompt on Claude, with an invented trip and made-up messages. No database.
//
//   pnpm chat                                    # every message once
//   pnpm chat --runs 3 --budget 10               # three times each, stopping before 10 US cents
//   pnpm chat --only "skiing"                    # some of them, by name
//   pnpm chat --message "When do we land?"       # one of your own: shows the whole answer
//
// Needs ANTHROPIC_API_KEY, in the environment or .env.local, and costs real money: about 0.06¢ a message.
// TRIP_CHAT_MODEL picks another model.

import { parseArgs } from "node:util";

import nextEnv from "@next/env";

import { costInDollars } from "@/features/extraction/cost";
import { converse } from "@/features/trip-chat/claude";

import { CASES, type Case } from "./trip-chat/cases.ts";
import { CONTEXT, TRIP } from "./trip-chat/trip.ts";

nextEnv.loadEnvConfig(process.cwd());
// Only our own lines are worth reading here.
console.info = () => {};

const { values: options } = parseArgs({
  options: {
    runs: { type: "string", default: "1" },
    budget: { type: "string", default: "5" },
    only: { type: "string" },
    message: { type: "string" },
  },
});
const runs = Number(options.runs);
const budget = Number(options.budget) / 100;
if (!(runs >= 1) || !(budget > 0)) throw new Error("--runs and --budget (US cents) are numbers.");
if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY isn't set.");

/** More than any one message has cost, so that the budget is never passed. */
const RESERVE = 0.005;
const NOW = new Date("2026-12-20T18:30:00Z");

let spent = 0;
let calls = 0;
const times: number[] = [];
const costs: number[] = [];

async function ask({ message, history = [], you = "Maya" }: Omit<Case, "name" | "check">) {
  const started = Date.now();
  let cost = 0;
  try {
    const { answer, resolved } = await converse(
      { trip: TRIP, you, message, history, now: NOW, localTime: "2026-12-20T18:30" },
      CONTEXT,
      {
        onCall: (usage) => {
          const dollars = costInDollars(usage);
          if (dollars === undefined) throw new Error(`No known price for ${usage.model}`);
          calls++;
          cost += dollars;
          spent += dollars;
          if (options.message) console.log(usage);
        },
      },
    );
    return { answer, got: { resolved, reply: answer.reply } };
  } finally {
    times.push(Date.now() - started);
    costs.push(cost);
  }
}

const cents = (dollars: number) => `${(dollars * 100).toFixed(3)}¢`;
const middle = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;

if (options.message) {
  const { answer, got } = await ask({ message: options.message });
  console.log(JSON.stringify(answer, null, 2), got.resolved.problems, cents(spent));
} else {
  const cases = CASES.filter(({ name }) => !options.only || name.includes(options.only));
  const failed = new Map<string, number>();
  let done = 0;
  outer: for (let run = 1; run <= runs; run++) {
    for (const one of cases) {
      if (spent + RESERVE > budget) {
        console.log(`Stopped: ${cents(spent)} of ${cents(budget)} spent.`);
        break outer;
      }
      done++;
      let wrong: ReturnType<Case["check"]>;
      let reply = "";
      try {
        const { got } = await ask(one);
        reply = got.reply;
        wrong = one.check(got).filter(Boolean);
      } catch (error) {
        wrong = [String(error)];
      }
      if (wrong.length > 0) failed.set(one.name, (failed.get(one.name) ?? 0) + 1);
      console.log(`${wrong.length > 0 ? "✗" : "✓"} ${run} ${one.name}: ${reply || "(no reply)"}`);
      for (const text of wrong) console.log(`    ${text}`);
    }
  }
  const bad = [...failed.values()].reduce((sum, count) => sum + count, 0);
  console.log(
    `\n${done - bad} of ${done} right · ${calls} calls · ${cents(spent)} in total · ${cents(middle(costs))} a message · ${(middle(times) / 1000).toFixed(1)}s in the middle, ${(Math.max(...times) / 1000).toFixed(1)}s at most`,
  );
  if (failed.size > 0) console.log([...failed].map(([name, n]) => `${name} ×${n}`).join(", "));
}
