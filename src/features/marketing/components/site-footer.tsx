import { Logo } from "@/components/brand/logo";

export function SiteFooter() {
  return (
    <footer className="flex flex-wrap items-center gap-x-6 gap-y-1 px-3 pt-6 pb-7 text-[16px]">
      <Logo className="mr-auto" />
      <span>Group travel, minus the admin.</span>
    </footer>
  );
}
