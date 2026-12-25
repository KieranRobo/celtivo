import { KindDisc } from "@/features/trip-board/components/kind-disc";

import type { ItemLine } from "../schema";

/** An item as it's stored, so that a wrong time in the words is next to the right one. */
export function ItemRow({ item }: { item: ItemLine }) {
  return (
    <div className="flex items-start gap-3">
      <KindDisc category={item.category} />
      <div className="min-w-0 flex-1 text-[15px] leading-[1.35]">
        <p className="m-0 text-[16px] font-extrabold">{item.title}</p>
        {item.lines.map((line, index) => (
          <p key={index} className="m-0">
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}
