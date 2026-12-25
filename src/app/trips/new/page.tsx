import type { Metadata } from "next";

import { Logo } from "@/components/brand/logo";
import { CreateTripForm } from "@/features/trips/components/create-trip-form";

export const metadata: Metadata = {
  title: "Create a trip",
};

export default function NewTripPage() {
  return (
    <main className="flex page-ground flex-col pb-2 sm:pb-5">
      <header className="px-2 pt-2.5 pb-2">
        <Logo />
      </header>
      <CreateTripForm />
    </main>
  );
}
