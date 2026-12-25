"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Which step of a form is showing, starting from 1. Each step is an entry in the browser's history, so
 * its back button, and a phone's back swipe, go back a step rather than losing the form.
 */
export function useSteps(count: number) {
  const [step, setStep] = useState(1);

  // Runs when the page loads, and again when Next shows a page it had kept in the background. Either way
  // the address can name a step whose answers are gone, so make it match.
  const showing = useRef(step);
  useEffect(() => {
    showing.current = step;
  }, [step]);
  useEffect(() => {
    if (stepInAddress() !== showing.current) {
      window.history.replaceState(null, "", addressOf(showing.current));
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const asked = stepInAddress();
      if (asked >= 1 && asked <= count) setStep(asked);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [count]);

  function goTo(next: number) {
    if (next === step) return;
    window.history.pushState(null, "", addressOf(next));
    setStep(next);
  }

  return { step, goTo, goBack: () => window.history.back(), startAgain: () => setStep(1) };
}

const stepInAddress = () => Number(new URLSearchParams(window.location.search).get("step") ?? 1);

const addressOf = (step: number) => (step === 1 ? window.location.pathname : `?step=${step}`);
