import { AirplaneTiltIcon, ForkKnifeIcon } from "@phosphor-icons/react";

/** The trip page taking shape beside the form. Only on a big screen: a phone has no room for it. */
export function TripPreview({
  name,
  destination,
  roughDates,
  people,
}: {
  name: string;
  destination: string;
  roughDates: string;
  people: string[];
}) {
  const place = [destination, roughDates].map((text) => text.trim()).filter(Boolean);
  return (
    <section aria-label="Your trip page so far" className="flex flex-col gap-2 max-lg:hidden">
      <div className="flex flex-1 flex-col gap-4 rounded-[30px] bg-neutral-100 px-[clamp(20px,2.4vw,32px)] py-[26px] text-ink">
        <p className="m-0 text-[18px] leading-tight font-bold">Your trip page</p>
        <p className="headline text-[clamp(50px,5.6vw,76px)]">{name.trim() || "Your trip"}</p>
        <p className="m-0 text-[21px] leading-[1.3] font-semibold break-words">
          {place.join(", ") || "Somewhere, sometime"}
        </p>
        <ul className="m-0 mt-auto flex list-none flex-wrap gap-1.5 p-0">
          {people
            .filter((person) => person.trim())
            .map((person, index) => (
              <li
                key={index}
                className="max-w-full truncate rounded-full bg-neutral-200 px-4 py-1.5 text-[16px] font-bold"
              >
                {person}
              </li>
            ))}
        </ul>
      </div>
      <p className="m-0 flex items-center gap-3.5 rounded-3xl border-2 border-dashed border-ink-line px-5 py-4 text-[16px] leading-[1.35]">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-trip-flight">
          <AirplaneTiltIcon size={21} weight="bold" aria-hidden />
        </span>
        <span>
          <span className="font-bold">Flights land here</span>
          <br />
          Forward one confirmation to fill this in
        </span>
      </p>
      <p className="m-0 flex items-center gap-3.5 rounded-3xl border-2 border-dashed border-ink-line px-5 py-4 text-[16px] leading-[1.35]">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-trip-food text-ink">
          <ForkKnifeIcon size={21} weight="bold" aria-hidden />
        </span>
        <span>
          <span className="font-bold">So does everything else</span>
          <br />
          Stays, trains, dinners, lessons
        </span>
      </p>
    </section>
  );
}
