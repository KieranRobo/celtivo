import type { RawPlan } from "../../src/features/trip-page/schema.ts";

// The fake Claude's page plan: every item once, and one checklist. When the page-plan step goes, delete
// this file and its two uses in server.ts.

export const isPagePlan = (schema: object) => "blocks" in schema;

export function planPage(prompt: string): RawPlan {
  const lines = /<items>\n([\s\S]*?)\n<\/items>/.exec(prompt)?.[1].split("\n") ?? [];
  const items = lines.map((line) => JSON.parse(line) as { id: string; category: string });
  const ids = (isFlight: boolean) =>
    items.filter(({ category }) => (category === "flight") === isFlight).map(({ id }) => id);
  return {
    headline: "Sample notes from the fake Claude",
    blocks: [
      { type: "arrivals", itemIds: ids(true) },
      { type: "timeline", title: "Plans", itemIds: ids(false) },
      {
        type: "checklist",
        title: "Don't forget",
        entries: [{ text: "Sample checklist entry", itemIds: [] }],
      },
    ],
  };
}
