const facts = [
  {
    title: "Your emails stay private",
    copy: "The group sees the plan and the subject line, never the email itself.",
  },
  {
    title: "No booking references on the page",
    copy: "The group doesn't need them, and they can be used to change a booking.",
  },
  {
    title: "You check screenshots first",
    copy: "See what was read and fix it before anyone else sees it.",
  },
  {
    title: "We don't keep your images",
    copy: "Claude, Anthropic's AI, reads them for you. Then they're gone.",
  },
];

export function Privacy() {
  return (
    <section
      aria-label="Privacy"
      className="rounded-[30px] bg-neutral-100 px-[clamp(20px,3.2vw,44px)] py-[34px] text-ink"
    >
      <ul className="m-0 grid list-none gap-x-8 gap-y-6 p-0 sm:grid-cols-2 lg:grid-cols-4">
        {facts.map(({ title, copy }) => (
          <li key={title}>
            <h2 className="m-0 text-[20px] leading-[1.2]">{title}</h2>
            <p className="m-0 mt-1.5 text-[16px] leading-[1.45]">{copy}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
