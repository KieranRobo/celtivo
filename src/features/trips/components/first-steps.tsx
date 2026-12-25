"use client";

import {
  AirplaneTiltIcon,
  BedIcon,
  ChatCircleTextIcon,
  EnvelopeSimpleIcon,
  ImagesIcon,
  TicketIcon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { useTravellers } from "@/features/travellers/components/traveller-provider";
import { requestAdd } from "@/features/uploads/add-request";
import { cn } from "@/lib/utils";

/** What a trip shows until it has a plan: get the group in, then get the first booking in. */
export function FirstSteps({ name, url }: { name: string; url: string }) {
  const message = `${name}: all our bookings go here. ${url}`;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section
          id="share"
          data-live="share"
          aria-labelledby="first-share"
          className="flex flex-col justify-between gap-9 rounded-[30px] bg-trip-other px-[clamp(20px,3.2vw,40px)] py-[clamp(24px,3vw,38px)] text-ink lg:min-h-[500px]"
        >
          <div>
            <p className="m-0 mb-3.5 text-[20px] leading-tight font-bold">Up first</p>
            <h2 id="first-share" className="headline text-[clamp(50px,7.4vw,100px)]">
              Send the group the link
            </h2>
            <p className="m-0 mt-[18px] max-w-[40ch] text-[19px] leading-[1.4] font-medium">
              They tap it, pick their name and they&apos;re in. Nothing to install.
            </p>
          </div>
          <div>
            <p className="m-0 mb-2.5 text-[19px] leading-[1.3] font-bold break-all">{url}</p>
            <div className="flex flex-wrap gap-2">
              <CopyButton
                text={url}
                copiedMessage="Trip link copied"
                variant="dark"
                size="lg"
                className="flex-1 sm:flex-none"
              >
                Copy link
              </CopyButton>
              <Button asChild variant="secondary" size="lg" className="flex-1 sm:flex-none">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(message)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Send on WhatsApp
                </a>
              </Button>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="first-booking"
          className="flex flex-col justify-between gap-6 rounded-[30px] bg-ink-raised px-[clamp(20px,2.4vw,30px)] pt-[26px] pb-3"
        >
          <div>
            <h2 id="first-booking" className="headline text-[clamp(36px,3.6vw,46px)]">
              Then add a booking
            </h2>
            <p className="m-0 mt-3 text-[17px] leading-[1.4]">
              Your flight or the place you&apos;re staying is a good start. The page builds itself
              from there.
            </p>
          </div>
          <ul className="m-0 list-none p-0">
            <ForwardAnEmail />
            <Way
              icon={ImagesIcon}
              title="Add a screenshot"
              line="A booking, a chat or a photo of a ticket"
            >
              <Button variant="light" onClick={() => requestAdd("images")}>
                Choose
              </Button>
            </Way>
            <Way
              icon={ChatCircleTextIcon}
              title="Paste a message"
              line="Anything with a plan in it"
            >
              <Button variant="light" onClick={() => requestAdd("text")}>
                Paste
              </Button>
            </Way>
          </ul>
        </section>
      </div>

      <ul aria-label="Nothing booked yet" className="m-0 grid list-none gap-2 p-0 sm:grid-cols-3">
        <Gap icon={AirplaneTiltIcon} colour="bg-trip-flight text-neutral-100" title="Getting there">
          No flights yet
        </Gap>
        <Gap icon={BedIcon} colour="bg-trip-stay text-neutral-100" title="Staying">
          Nowhere yet
        </Gap>
        <Gap icon={TicketIcon} colour="bg-trip-activity text-ink" title="Doing">
          Wide open
        </Gap>
      </ul>
    </div>
  );
}

function ForwardAnEmail() {
  const { you, ask } = useTravellers();
  return (
    <Way
      icon={EnvelopeSimpleIcon}
      title="Forward an email"
      line={you ? you.inboundAddress : "To your own address for this trip"}
    >
      {you ? (
        <CopyButton
          text={you.inboundAddress}
          copiedMessage="Forwarding address copied"
          aria-label="Copy your address"
          variant="light"
        >
          Copy
        </CopyButton>
      ) : (
        // Unknown until the browser has looked it up.
        <Button variant="light" disabled={you === undefined} onClick={ask}>
          Get it
        </Button>
      )}
    </Way>
  );
}

function Way({
  icon: WayIcon,
  title,
  line,
  children,
}: {
  icon: typeof ImagesIcon;
  title: string;
  line: string;
  /** The button. */
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3.5 border-t-2 border-ink-line/40 py-4">
      <WayIcon size={28} weight="bold" className="shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <h3 className="m-0 text-[20px] leading-[1.2]">{title}</h3>
        <p className="m-0 mt-0.5 text-[16px] leading-[1.35] [overflow-wrap:anywhere]">{line}</p>
      </div>
      {children}
    </li>
  );
}

function Gap({
  icon: GapIcon,
  colour,
  title,
  children,
}: {
  icon: typeof ImagesIcon;
  colour: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3.5 rounded-3xl border-2 border-dashed border-ink-line px-5 py-4 text-[16px] leading-[1.35]">
      <span
        className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", colour)}
      >
        <GapIcon size={21} weight="bold" aria-hidden />
      </span>
      <span>
        <span className="font-bold">{title}</span>
        <br />
        {children}
      </span>
    </li>
  );
}
