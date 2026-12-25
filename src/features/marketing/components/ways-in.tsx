import {
  AirplaneTiltIcon,
  ChatCircleTextIcon,
  EnvelopeSimpleIcon,
  ForkKnifeIcon,
  ImagesIcon,
  TicketIcon,
} from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type Way = {
  icon: typeof ImagesIcon;
  title: string;
  copy: string;
  /** What someone sends, and the plan it becomes. */
  from: string;
  sent: ReactNode;
  plan: { icon: typeof ImagesIcon; colour: string; title: string; line: string; time: string };
};

const ways: Way[] = [
  {
    icon: EnvelopeSimpleIcon,
    title: "Forward the email",
    copy: "Each person gets their own address for the trip.",
    from: "Fwd: Your booking is confirmed",
    sent: (
      <>
        <span className="font-bold">Outbound, Fri 21 May</span>
        <br />
        Dublin (DUB) 10:05
        <br />
        Lisbon (LIS) 12:50
        <br />
        Passengers: 3
      </>
    ),
    plan: {
      icon: AirplaneTiltIcon,
      colour: "bg-trip-flight text-neutral-100",
      title: "DUB to LIS",
      line: "Aoife, Tom, Jack",
      time: "10:05",
    },
  },
  {
    icon: ImagesIcon,
    title: "Add a screenshot",
    copy: "A booking app, a chat or a photo of a paper ticket.",
    from: "Photo of a ticket",
    sent: (
      <>
        <span className="text-[19px] font-bold">SURF LESSON x 9</span>
        <br />
        Sat 22 May, 16:00 to 18:00
        <br />
        Costa da Caparica
        <br />
        Wetsuits included
      </>
    ),
    plan: {
      icon: TicketIcon,
      colour: "bg-trip-activity text-ink",
      title: "Surf lesson",
      line: "Costa da Caparica",
      time: "16:00",
    },
  },
  {
    icon: ChatCircleTextIcon,
    title: "Paste a message",
    copy: "Copy it from the group chat, exactly as it was sent.",
    from: "Priya, in the group chat",
    sent: "ok booked!! 8.30 sat, place in alfama, told them it's ana's birthday so expect singing",
    plan: {
      icon: ForkKnifeIcon,
      colour: "bg-trip-food text-ink",
      title: "Birthday dinner",
      line: "Alfama, Sat 22 May",
      time: "20:30",
    },
  },
];

/** The three ways to add a booking, each with what goes in and what comes out. */
export function WaysIn() {
  return (
    <section
      aria-labelledby="ways-heading"
      className="mt-[clamp(48px,6vw,80px)] rounded-[30px] bg-ink-raised px-[clamp(20px,3.2vw,44px)] py-[clamp(36px,5vw,64px)]"
    >
      <h2 id="ways-heading" className="headline text-[clamp(38px,5.4vw,72px)]">
        Get bookings in without typing them
      </h2>
      <p className="m-0 mt-4 max-w-[56ch] text-[19px] leading-[1.4]">
        Flights, ferries, ski hire, a babysitter. If there&apos;s a plan in it, Celtivo can read it.
      </p>
      <ul className="m-0 mt-10 grid list-none gap-x-6 gap-y-12 p-0 lg:grid-cols-3">
        {ways.map(({ icon: WayIcon, title, copy, from, sent, plan }) => (
          <li key={title} className="flex flex-col gap-[18px]">
            <div className="lg:min-h-[84px]">
              <h3 className="m-0 flex items-center gap-2.5 text-[26px] tracking-[-0.03em]">
                <WayIcon size={26} weight="bold" className="shrink-0" aria-hidden />
                {title}
              </h3>
              <p className="m-0 mt-2 text-[17px] leading-[1.4]">{copy}</p>
            </div>
            <div className="min-h-[164px] rounded-[22px] bg-neutral-100 px-5 py-[18px] text-[15px] leading-[1.45] text-ink">
              <p className="m-0 mb-2 text-[14px] text-neutral-700">{from}</p>
              <p className="m-0">{sent}</p>
            </div>
            <div className="flex items-center gap-3 px-1">
              <span
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-full",
                  plan.colour,
                )}
              >
                <plan.icon size={21} weight="bold" aria-hidden />
              </span>
              <p className="m-0 min-w-0 flex-1 text-[15px] leading-[1.35]">
                <span className="text-[18px] font-bold">{plan.title}</span>
                <br />
                {plan.line}
              </p>
              <span className="text-[18px] font-bold">{plan.time}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
