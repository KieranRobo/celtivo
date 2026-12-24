"use client";

import { Button } from "@/components/ui/button";
import { CopyLink } from "@/features/trips/components/copy-link";

import { useTravellers } from "./traveller-provider";

/** The visitor's own forwarding address, which says who an email came through. */
export function YourAddress() {
  const { you, ask } = useTravellers();
  if (you === undefined) {
    return <div className="h-[110px] animate-pulse rounded-control bg-section-ghost" />;
  }
  if (you === null) {
    return (
      <Button size="lg" className="w-full" onClick={ask}>
        Say who you are to get your address
      </Button>
    );
  }
  return (
    <>
      <CopyLink
        url={you.inboundAddress}
        label="Copy your address"
        copiedMessage="Forwarding address copied"
      />
      <p className="m-0 mt-3 text-[13px] leading-5 text-[color-mix(in_srgb,var(--color-neutral-100)_74%,transparent)]">
        This one is yours, {you.name}: whatever arrives through it shows as added by you. Everyone
        else gets their own on this page.
      </p>
    </>
  );
}
