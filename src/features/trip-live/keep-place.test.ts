import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { settle, takeSnapshot } from "./keep-place";

const ROW = 100;
const scrollBy = vi.fn();
const animate = vi.fn();
let isMotionReduced = false;
let scrolled = 0;

/** A page of rows 100px high, since jsdom lays nothing out. */
function page(...keys: string[]): HTMLElement {
  const root = document.createElement("div");
  for (const [index, key] of keys.entries()) {
    const row = document.createElement("div");
    row.dataset.live = key;
    row.innerHTML = `<details><summary>${key}</summary></details>`;
    row.getBoundingClientRect = () => new DOMRect(0, index * ROW - scrolled, 300, ROW);
    row.animate = () => animate(key);
    root.append(row);
  }
  return root;
}

beforeEach(() => {
  scrolled = 0;
  isMotionReduced = false;
  vi.stubGlobal("scrollBy", scrollBy);
  vi.stubGlobal("matchMedia", () => ({ matches: isMotionReduced }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("scrolls by as much as the topmost thing on screen moved", () => {
  scrolled = 250;
  const before = takeSnapshot(page("name", "item-1", "item-2", "item-3"));
  settle(page("name", "item-new", "item-1", "item-2", "item-3"), before);
  expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: ROW, behavior: "instant" });
});

it("goes by the next thing down when that one is gone", () => {
  scrolled = 250;
  const before = takeSnapshot(page("name", "item-1", "item-2", "item-3"));
  settle(page("name", "item-1", "item-3"), before);
  expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: -ROW, behavior: "instant" });
});

it("stays put at the top, where new things may push the rest down", () => {
  const before = takeSnapshot(page("name", "item-1"));
  settle(page("name", "item-new", "item-1"), before);
  expect(scrollBy).not.toHaveBeenCalled();
});

it("keeps details open, on the right leg of a flight", () => {
  const old = page("item-1", "item-1", "item-2");
  old.querySelectorAll("details")[1].open = true;
  const next = page("item-new", "item-1", "item-1", "item-2");
  settle(next, takeSnapshot(old));
  expect([...next.querySelectorAll("details")].map(({ open }) => open)).toEqual([
    false,
    false,
    true,
    false,
  ]);
});

it("fades in new items and emails only, unless motion is reduced", () => {
  const before = takeSnapshot(page("item-1"));
  settle(page("item-1", "item-2", "email-1", "alert"), before);
  expect(animate.mock.calls.flat()).toEqual(["item-2", "email-1"]);

  animate.mockClear();
  isMotionReduced = true;
  settle(page("item-1", "item-2"), before);
  expect(animate).not.toHaveBeenCalled();
});
