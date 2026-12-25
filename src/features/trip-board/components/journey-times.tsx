import { MapPinIcon } from "@phosphor-icons/react/ssr";

import { cn } from "@/lib/utils";

import type { JourneyEnd, JourneyShape } from "../journey";

type Size = "lg" | "md" | "sm";

const TIME: Record<Size, string> = {
  lg: "text-[38px] lg:text-[52px] font-extrabold tracking-[-0.03em]",
  md: "text-[30px] lg:text-[36px] font-extrabold tracking-[-0.025em]",
  sm: "text-[17px] font-bold",
};
const PLACE: Record<Size, string> = {
  lg: "text-[19px] lg:text-[24px] font-bold",
  md: "text-[18px] lg:text-[20px] font-bold",
  sm: "text-[16px] font-medium",
};

/** When a journey leaves and arrives, one row each, with how long it takes between them. */
export function JourneyTimes({
  journey: { from, to, length, notes },
  size,
}: {
  journey: JourneyShape;
  size: Size;
}) {
  return (
    <>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 leading-[1.15]">
        <End end={from} verb="Leaves" size={size} />
        {to && (
          <>
            {length && (
              <p className="col-span-2 m-0 flex items-center gap-2.5 py-1 text-[14px] leading-[1.35] font-medium">
                <span
                  aria-hidden
                  className={cn(
                    "ml-1 w-0.5 rounded-full bg-current/45",
                    size === "sm" ? "h-3" : "h-5",
                  )}
                />
                {length}
              </p>
            )}
            <End end={to} verb="Arrives" size={size} />
          </>
        )}
      </div>
      {notes && <Place>{notes}</Place>}
    </>
  );
}

/** Without a place, the row says which end it is. With one, only screen readers need telling. */
function End({
  end: { time, day, place, stop, clock },
  verb,
  size,
}: {
  end: JourneyEnd;
  verb: string;
  size: Size;
}) {
  return (
    <p className="col-span-2 m-0 grid grid-cols-subgrid items-baseline">
      <span className={cn("tabular-nums", time ? TIME[size] : PLACE[size])}>
        {time ?? "Time not given"}
      </span>{" "}
      <span className={cn("min-w-0 [overflow-wrap:anywhere]", PLACE[size])}>
        <span className={cn(place && "sr-only")}>{verb} </span>
        {place}
        {[clock, day].map(
          (note) =>
            note && (
              <span key={note} className="font-medium">
                {" "}
                · {note}
              </span>
            ),
        )}
        {stop && " "}
        {stop && (
          <span className="block pt-0.5 text-[15px] leading-[1.35] font-medium tracking-normal">
            {stop}
          </span>
        )}
      </span>
    </p>
  );
}

/** A place in the booking's own words, however long, on a line of its own. */
export function Place({ children }: { children: string }) {
  return (
    <p className="m-0 mt-2 flex items-start gap-1.5 text-[15px] leading-[1.35] font-medium">
      <MapPinIcon size={18} weight="bold" className="mt-px shrink-0" aria-hidden />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </p>
  );
}
