"use client";

import { useSyncExternalStore } from "react";

// Which traveller this browser belongs to, remembered for each trip. It's a label, not a login:
// see schema.ts.

const keyFor = (slug: string) => `celtivo-traveller:${slug}`;

/** Used when the browser won't store anything; it lasts until the page closes. */
const inMemory = new Map<string, string>();
const listeners = new Set<() => void>();

function savedTravellerId(slug: string): string | null {
  try {
    return inMemory.get(slug) ?? localStorage.getItem(keyFor(slug));
  } catch {
    return inMemory.get(slug) ?? null;
  }
}

export function saveTravellerId(slug: string, id: string) {
  try {
    localStorage.setItem(keyFor(slug), id);
    inMemory.delete(slug);
  } catch {
    // Private mode or full storage.
    inMemory.set(slug, id);
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Fires when another tab changes it.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The saved id, or null when nobody was picked. Undefined on the server, which can't know. */
export function useSavedTravellerId(slug: string): string | null | undefined {
  return useSyncExternalStore(
    subscribe,
    () => savedTravellerId(slug),
    () => undefined,
  );
}
