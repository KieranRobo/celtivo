"use client";

import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { Button, type ButtonProps } from "./button";

/** Copies some text and says so for a moment. */
export function CopyButton({
  text,
  copiedMessage,
  children,
  ...props
}: Omit<ButtonProps, "onClick" | "asChild"> & {
  text: string;
  /** Read out once it's copied. */
  copiedMessage: string;
}) {
  const [isCopied, setIsCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(text);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  }

  return (
    <>
      <Button {...props} onClick={copy}>
        {isCopied ? <CheckIcon size={18} weight="bold" /> : <CopyIcon size={18} weight="bold" />}
        {isCopied ? "Copied" : children}
      </Button>
      <span role="status" className="sr-only">
        {isCopied ? copiedMessage : ""}
      </span>
    </>
  );
}
