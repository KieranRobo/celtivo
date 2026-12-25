"use client";

import { useSyncExternalStore } from "react";

import { cookieFor } from "./cookie";

// Which traveller this browser belongs to, remembered for each trip. It's a label, not a login:
// see schema.ts. A cookie holds a copy, so that the server can draw the board as theirs straight away.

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

/** A year, and only sent with this trip's own page. */
export function copyToCookie(slug: string, id: string) {
  const isSecure = window.location.protocol === "https:";
  document.cookie = [
    `${cookieFor(slug)}=${encodeURIComponent(id)}`,
    `path=/trip/${encodeURIComponent(slug)}`,
    "max-age=31536000",
    "samesite=lax",
    ...(isSecure ? ["secure"] : []),
  ].join("; ");
}

export function saveTravellerId(slug: string, id: string) {
  try {
    localStorage.setItem(keyFor(slug), id);
    inMemory.delete(slug);
  } catch {
    // Private mode or full storage.
    inMemory.set(slug, id);
  }
  copyToCookie(slug, id);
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

/**
 * The saved id, or null when nobody was picked. On the server it's the cookie's, or undefined without one,
 * when it can't know.
 */
export function useSavedTravellerId(
  slug: string,
  rememberedId?: string,
): string | null | undefined {
  return useSyncExternalStore(
    subscribe,
    () => savedTravellerId(slug),
    () => rememberedId,
  );
}
