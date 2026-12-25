import { AirplaneTiltIcon, BedIcon, VanIcon } from "@phosphor-icons/react/ssr";

import { cn } from "@/lib/utils";

const questions = [
  {
    who: "Tom",
    asks: "what time does everyone land??",
    icon: AirplaneTiltIcon,
    block: "bg-trip-flight text-neutral-100",
    answer: "10:35, 12:50, 15:15 and 18:20",
    detail: "Every flight in one list, with who's on it, in local time.",
  },
  {
    who: "Carmen",
    asks: "sorry what's the address again",
    icon: BedIcon,
    block: "bg-trip-stay text-neutral-100",
    answer: "Rua Inventada 12, Graça",
    detail: "The address and check-in time, there for everyone.",
  },
  {
    who: "Lena",
    asks: "when does the van have to be back?",
    icon: VanIcon,
    block: "bg-trip-transport text-ink",
    answer: "Tonight at 19:30",
    detail: "What's on now and what's next are always at the top.",
  },
  {
    who: "Ana",
    asks: "has jack booked a flight home",
    icon: AirplaneTiltIcon,
    block: "border-2 border-dashed border-trip-stay",
    answer: "Jack hasn't",
    detail: "Missing flights home are listed, so you don't keep a spreadsheet.",
  },
];

/** What a group chat keeps asking, and where the trip page answers it. */
export function ChatAnswers() {
  return (
    <section
      aria-labelledby="answers-heading"
      className="mt-2 rounded-[30px] bg-neutral-100 px-[clamp(20px,3.2vw,44px)] py-[clamp(40px,5.6vw,76px)] text-ink"
    >
      <h2 id="answers-heading" className="headline max-w-[14ch] text-[clamp(38px,5.4vw,72px)]">
        Stop scrolling up for the answer
      </h2>
      <p className="m-0 mt-4 max-w-[54ch] text-[19px] leading-[1.4]">
        Keep the group chat for the jokes. These questions get answered on the trip page.
      </p>
      <ul className="m-0 mt-[clamp(28px,3.4vw,44px)] grid list-none gap-x-4 gap-y-9 p-0 sm:grid-cols-2 xl:grid-cols-4">
        {questions.map(({ who, asks, icon: AnswerIcon, block, answer, detail }) => (
          <li key={asks} className="flex flex-col gap-3">
            <div className="flex max-w-[92%] flex-1 flex-col justify-end self-start">
              <p className="m-0 mb-1 ml-3.5 text-[14px] text-neutral-700">{who}</p>
              <p className="m-0 rounded-[22px] rounded-bl-md bg-neutral-200 px-[18px] py-3 text-[19px] leading-[1.3] font-semibold">
                {asks}
              </p>
            </div>
            <div
              className={cn(
                "flex min-h-[214px] flex-col justify-between gap-6 rounded-[30px] px-[22px] py-5",
                block,
              )}
            >
              <AnswerIcon size={30} weight="bold" aria-hidden />
              <div>
                <p className="m-0 text-[28px] leading-[1.05] font-extrabold tracking-[-0.03em]">
                  {answer}
                </p>
                <p className="m-0 mt-2 text-[16px] leading-[1.35] font-medium">{detail}</p>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
