import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// jsdom doesn't implement ResizeObserver; Radix primitives need it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(() => {
  cleanup();
});

// next/font only works in Next's own build.
vi.mock("next/font/google", () => ({ Bricolage_Grotesque: () => ({ variable: "" }) }));
