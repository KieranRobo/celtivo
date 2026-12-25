import { AirplaneTiltIcon } from "@phosphor-icons/react/ssr";
import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex page-ground flex-col pb-2 sm:pb-5">
      <header className="px-2 pt-2.5 pb-2">
        <Logo />
      </header>
      <main className="relative flex flex-1 flex-col items-start justify-between gap-9 overflow-hidden rounded-[30px] bg-trip-flight p-[clamp(26px,3.2vw,44px)]">
        <AirplaneTiltIcon
          aria-hidden
          weight="bold"
          className="pointer-events-none absolute top-24 -right-12 size-[250px] -rotate-12 opacity-[0.13] lg:size-[460px]"
        />
        <h1 className="relative headline max-w-[11ch] text-[clamp(50px,8vw,104px)]">
          This page missed its flight
        </h1>
        <div className="relative">
          <p className="m-0 mb-[18px] max-w-[46ch] text-[19px] leading-[1.4] font-medium">
            There&apos;s nothing at this link. If someone sent you a trip, ask them to copy the link
            again.
          </p>
          <Button asChild size="lg">
            <Link href="/">Go to Celtivo</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
