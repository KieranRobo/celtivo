import { TripNameForm } from "./trip-name-form";

const landings = [
  { time: "10:35", from: "London", who: "Ana, Sam, Priya" },
  { time: "12:50", from: "Dublin", who: "Aoife, Tom, Jack" },
  { time: "15:15", from: "Berlin", who: "Lena, Max" },
  { time: "18:20", from: "Madrid", who: "Carmen" },
];

/** Laid out like a trip page, with creating a trip as the first thing on it. */
export function Hero() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <section
        aria-labelledby="hero-heading"
        className="flex flex-col justify-between gap-[clamp(28px,3.4vw,48px)] rounded-[30px] bg-trip-other px-[clamp(20px,3.2vw,44px)] py-[clamp(26px,3.2vw,44px)] text-ink"
      >
        <div>
          <h1 id="hero-heading" className="headline text-[clamp(50px,7.6vw,108px)]">
            Everyone&apos;s bookings. One&nbsp;trip page.
          </h1>
          <p className="m-0 mt-[clamp(18px,2vw,28px)] max-w-[46ch] text-[clamp(18px,1.65vw,21px)] leading-[1.38] font-medium">
            Forward a confirmation or add a screenshot. Celtivo puts it on a page the whole group
            can open: who lands when, where you&apos;re staying and what&apos;s next.
          </p>
        </div>
        <TripNameForm label="Start with a name" />
      </section>

      <div className="flex flex-col gap-2">
        <section
          aria-labelledby="landings-heading"
          className="flex flex-1 flex-col justify-between gap-7 rounded-[30px] bg-trip-flight px-[clamp(20px,2.2vw,28px)] py-[26px]"
        >
          <h2 id="landings-heading" className="headline text-[clamp(42px,4.6vw,60px)]">
            Nine people land in Lisbon
          </h2>
          <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
            {landings.map(({ time, from, who }) => (
              <li key={time} className="flex items-baseline gap-3.5">
                <span className="w-[74px] shrink-0 text-[26px] font-extrabold tracking-[-0.03em]">
                  {time}
                </span>
                <span className="text-[17px] leading-[1.3] font-medium">
                  <span className="font-bold">{who}</span>
                  <br />
                  from {from}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <p className="m-0 rounded-3xl border-2 border-dashed border-ink-line px-5 py-3.5 text-[17px] leading-[1.4]">
          <span className="font-bold">Still missing</span>
          <br />
          Jack has no return flight yet
        </p>
      </div>
    </div>
  );
}
