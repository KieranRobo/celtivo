// Looks after the reader when the trip page is replaced by a newer one: what they were looking at stays
// where it was on screen, and new things fade in.
//
// It goes by `data-live` keys in the DOM, not by React's keys, because the board moves an item to
// a different card as its time comes, where React makes it anew. A flight has one element per leg or direction,
// so a key can repeat. Items and emails start with "item-" and "email-", and anything else
// only marks a place.

export const itemKey = (id: string) => `item-${id}`;
export const emailKey = (id: string) => `email-${id}`;

const FADE_MS = 500;

export type Snapshot = {
  /** What's on screen, from the top down, and how far down it is. */
  visible: { name: string; top: number }[];
  open: Set<string>;
  keys: Set<string>;
  content: string;
};

export type Changes = { newItems: number; isDifferent: boolean };

/** Its own details, not those of another booking inside it, which has a key of its own. */
const detailsOf = (element: HTMLElement) =>
  [...element.querySelectorAll("details")].find(
    (details) => details.closest("[data-live]") === element,
  );

type Marked = { element: HTMLElement; key: string; name: string };

function findMarked(root: HTMLElement): Marked[] {
  const seen = new Map<string, number>();
  return [...root.querySelectorAll<HTMLElement>("[data-live]")].map((element) => {
    const key = element.dataset.live!;
    const nth = seen.get(key) ?? 0;
    seen.set(key, nth + 1);
    return { element, key, name: `${key}#${nth}` };
  });
}

const isItem = (key: string) => key.startsWith("item-");
const isAdded = (key: string) => isItem(key) || key.startsWith("email-");

/** Sorted, so that items only changing places isn't a difference worth announcing. */
const textOf = (marked: Marked[]) =>
  marked
    .filter(({ key }) => isItem(key))
    .map(({ element, name }) => `${name} ${element.textContent}`)
    .sort()
    .join("\n");

/** Call just before the page changes. */
export function takeSnapshot(root: HTMLElement): Snapshot {
  // Browsers that keep the place themselves go by element, and would move the page a second time.
  document.documentElement.style.overflowAnchor = "none";
  const marked = findMarked(root);
  return {
    visible: marked.flatMap(({ element, name }) => {
      const { top, bottom } = element.getBoundingClientRect();
      return bottom > 0 && top < window.innerHeight ? [{ name, top }] : [];
    }),
    open: new Set(marked.flatMap(({ element, name }) => (detailsOf(element)?.open ? [name] : []))),
    keys: new Set(marked.map(({ key }) => key)),
    content: textOf(marked),
  };
}

/** Call just after, before the browser paints. */
export function settle(root: HTMLElement, before: Snapshot): Changes {
  const marked = findMarked(root);
  const byName = new Map(marked.map(({ element, name }) => [name, element]));

  for (const name of before.open) {
    const element = byName.get(name);
    const details = element && detailsOf(element);
    if (details) details.open = true;
  }

  const anchor = before.visible.find(({ name }) => byName.has(name));
  if (anchor) {
    const moved = byName.get(anchor.name)!.getBoundingClientRect().top - anchor.top;
    // "instant", because the site scrolls smoothly by default.
    if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: "instant" });
  }
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      document.documentElement.style.overflowAnchor = "";
    }),
  );

  const added = marked.filter(({ key }) => isAdded(key) && !before.keys.has(key));
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (const { element } of added) {
      element.animate({ opacity: [0, 1] }, { duration: FADE_MS, easing: "ease-out" });
    }
  }
  return {
    newItems: new Set(added.map(({ key }) => key).filter(isItem)).size,
    isDifferent: textOf(marked) !== before.content,
  };
}
