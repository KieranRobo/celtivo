"use client";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";

import { useTravellers } from "./traveller-provider";

/** The visitor's own forwarding address, which says who an email came through. */
export function YourAddress() {
  const { you, ask } = useTravellers();
  if (you === undefined) {
    return <div className="h-[90px] animate-pulse rounded-2xl bg-ink" />;
  }
  if (you === null) {
    return (
      <Button variant="light" size="lg" className="w-full whitespace-normal" onClick={ask}>
        Say who you are to get your address
      </Button>
    );
  }
  return (
    <>
      <p className="m-0 mb-3 text-[17px] font-bold break-all">{you.inboundAddress}</p>
      <CopyButton
        text={you.inboundAddress}
        copiedMessage="Forwarding address copied"
        variant="light"
        size="lg"
        className="w-full"
      >
        Copy your address
      </CopyButton>
      <p className="m-0 mt-3 text-[15px] leading-[1.4]">
        This one is yours, {you.name}: whatever arrives through it shows as added by you. Everyone
        else gets their own on this page.
      </p>
    </>
  );
}
