import { PlusIcon } from "@phosphor-icons/react/ssr";
import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export function SiteHeader() {
  return (
    <header className="px-2 pt-3.5 pb-2">
      <nav aria-label="Main" className="flex items-center gap-3 sm:gap-6">
        <Logo className="mr-auto" />
        <a
          href="#example"
          className="inline-flex min-h-11 items-center text-[16px] font-bold text-neutral-100 underline-offset-4 hover:text-neutral-100 max-[389px]:hidden"
        >
          Example
        </a>
        <Button asChild className="gap-1.5 px-3 sm:px-5">
          <Link href="/trips/new">
            <PlusIcon size={18} weight="bold" aria-hidden />
            Create a trip
          </Link>
        </Button>
      </nav>
    </header>
  );
}
