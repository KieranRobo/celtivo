import { WarningCircleIcon } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

/** Something to look at before going on. */
export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-control bg-accent-200 px-4 py-3 text-[13.5px] text-accent-900">
      <WarningCircleIcon size={18} className="mt-0.5 shrink-0" aria-hidden />
      <div className="min-w-0 break-words">
        <p className="m-0 font-medium">{title}</p>
        {children}
      </div>
    </div>
  );
}
