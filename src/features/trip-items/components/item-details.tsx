"use client";

import type { ReactNode } from "react";

import {
  EditButton,
  useCanEdit,
  useNeedsCheck,
} from "@/features/item-editing/components/edit-button";

import type { SharedTripItem } from "../schema";

/** Everything else about an item, and the way to change it, behind a tap. Takes its colour from what it's on. */
export function ItemDetails({ item, children }: { item: SharedTripItem; children?: ReactNode }) {
  const { summary, details, addedBy } = item;
  const canEdit = useCanEdit();
  const needsCheck = useNeedsCheck(item);
  // Whoever uploaded or forwarded it, which needn't be who it's for.
  const added = addedBy && `Added by ${addedBy}`;
  if (!summary && details.length === 0 && !children) {
    // Not worth a tap on its own.
    return (
      <>
        {added && <p className="m-0 mt-1 text-[14px] leading-[1.45]">{added}</p>}
        {/* The "Check this" mark has its own. */}
        {canEdit && !needsCheck && (
          <div className="mt-2">
            <EditButton item={item} />
          </div>
        )}
      </>
    );
  }
  return (
    <details className="text-[14px] leading-[1.45] break-words">
      <summary className="-my-1 w-fit cursor-pointer py-3 pr-3 underline underline-offset-3 focus-visible:outline-current">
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
      {added && <p className="m-0 mt-1.5">{added}</p>}
      {canEdit && (
        <div className="mt-2.5 mb-1">
          <EditButton item={item} />
        </div>
      )}
    </details>
  );
}
