const steps = [
  {
    title: "Name the trip",
    copy: "That and your own name are all we need. Add the rest whenever.",
  },
  {
    title: "Send the link",
    copy: "Drop it in the group chat. People tap it, pick their name and they're in.",
  },
  {
    title: "Everyone adds theirs",
    copy: "One person's bookings make a useful page. Nine people's make the whole trip.",
  },
];

export function HowItWorks() {
  return (
    <section
      aria-labelledby="how-heading"
      className="px-[clamp(12px,2.4vw,32px)] py-[clamp(52px,6vw,80px)]"
    >
      <h2 id="how-heading" className="headline max-w-[20ch] text-[clamp(38px,5.4vw,72px)]">
        Ready before the next “so what&apos;s the plan?”
      </h2>
      <ol className="m-0 mt-10 grid list-none gap-x-7 gap-y-9 p-0 md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-4">
            <span
              aria-hidden="true"
              className="min-w-[38px] text-[64px] leading-[0.85] font-extrabold tracking-[-0.03em] text-trip-other"
            >
              {index + 1}
            </span>
            <div>
              <h3 className="m-0 text-[24px] leading-[1.1] tracking-[-0.03em]">{step.title}</h3>
              <p className="m-0 mt-2 max-w-[34ch] text-[17px] leading-[1.4]">{step.copy}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
