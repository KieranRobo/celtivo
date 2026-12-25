import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

type FieldProps = {
  label: ReactNode;
  /** Shown after the label in a lighter tone, e.g. "optional". */
  hint?: ReactNode;
  htmlFor?: string;
  error?: string;
  children: ReactNode;
} & Omit<ComponentProps<"div">, "children">;

/** A labelled form control with an optional hint and error message. */
export function Field({ label, hint, htmlFor, error, className, children, ...props }: FieldProps) {
  return (
    <div className={cn("flex flex-col", className)} {...props}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[16px] leading-[1.3] font-bold">
        {label}
        {hint && <span className="font-medium"> ({hint})</span>}
      </label>
      {children}
      {error && (
        <p
          role="alert"
          className="m-0 mt-1.5 w-fit rounded-md bg-danger-200 px-2 py-0.5 text-[14px] font-medium text-danger-600"
        >
          {error}
        </p>
      )}
    </div>
  );
}
