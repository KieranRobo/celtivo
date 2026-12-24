import type { ReactNode } from "react";

import type { SharedTripItem } from "../schema";

/** Everything else about an item, behind a tap. Takes its colour from what it's on. */
export function ItemDetails({
  item: { summary, details },
  children,
}: {
  item: Pick<SharedTripItem, "summary" | "details">;
  children?: ReactNode;
}) {
  if (!summary && details.length === 0 && !children) return null;
  return (
    <details className="mt-1 text-[14px] leading-[1.45] break-words">
      <summary className="w-fit cursor-pointer py-1 underline underline-offset-3 focus-visible:outline-current">
        Details
      </summary>
      {summary && <p className="m-0 mt-1">{summary}</p>}
      {details.length > 0 && (
        <dl className="m-0 mt-1.5 flex flex-col gap-1">
          {details.map((detail, index) => (
            <div key={index}>
              <dt className="inline font-semibold">{detail.label}: </dt>
              <dd className="m-0 inline">{detail.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </details>
  );
}
