import { TripNameForm } from "./trip-name-form";

export function ClosingCta() {
  return (
    <section
      aria-labelledby="closing-heading"
      className="mt-2 grid items-end gap-x-12 gap-y-8 rounded-[30px] bg-trip-other px-[clamp(20px,3.2vw,44px)] py-[clamp(36px,5vw,64px)] text-ink lg:grid-cols-2"
    >
      <h2 id="closing-heading" className="headline text-[clamp(38px,5.4vw,72px)]">
        Where are you all going?
      </h2>
      <TripNameForm label="Name your trip" />
    </section>
  );
}
