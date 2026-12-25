"use client";

import { useCallback } from "react";
import { create } from "zustand";

// What floats at the bottom of the trip page shares one place: "Reading 1 email…", the bar with Undo, and
// the chat's button, which moves up out of the way of the others.

const useTops = create<{ tops: Record<string, number> }>(() => ({ tops: {} }));

const setTop = (name: string, top: number) =>
  useTops.setState(({ tops }) =>
    tops[name] === top ? { tops } : { tops: { ...tops, [name]: top } },
  );

/** For something at the bottom of the screen: keeps track of how far up it reaches while it's shown. */
export function useFloorRef(name: string) {
  return useCallback(
    (element: HTMLElement | null) => {
      if (!element || typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver(() => {
        const { top, height } = element.getBoundingClientRect();
        setTop(name, height > 0 ? Math.ceil(window.innerHeight - top) : 0);
      });
      observer.observe(element);
      return () => {
        observer.disconnect();
        setTop(name, 0);
      };
    },
    [name],
  );
}

/** How far up from the bottom of the screen those reach now, in pixels. */
export const useFloor = () => useTops(({ tops }) => Math.max(0, ...Object.values(tops)));
