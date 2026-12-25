"use client";

import { useEffect, useState } from "react";

const TICK_MS = 30_000;

/**
 * The time, starting from the server's so both render the same page, then kept up to date. The landing
 * page's example trips are stopped at a moment instead.
 */
export function useNow(rendered: number, isStopped = false): number {
  const [now, setNow] = useState(rendered);
  useEffect(() => {
    if (isStopped) return;
    const tick = () => setNow(Date.now());
    // A phone pauses timers in the background, so catch up on coming back.
    const onVisible = () => document.visibilityState === "visible" && tick();
    const timer = setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", tick);
    };
  }, [isStopped]);
  return isStopped ? rendered : now;
}
