"use client";

import { useRouter } from "next/navigation";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTripDraft } from "@/features/trips/draft-store";
import { cn } from "@/lib/utils";

/** Names a trip and opens the create-trip screen with that name filled in. For a yellow block. */
export function TripNameForm({ label, className }: { label: string; className?: string }) {
  const id = useId();
  const router = useRouter();
  const name = useTripDraft((state) => state.name);
  const setName = useTripDraft((state) => state.setName);

  return (
    <form
      // Where it goes if it's sent before the page has loaded its script.
      action="/trips/new"
      className={cn("max-w-[620px]", className)}
      onSubmit={(event) => {
        event.preventDefault();
        router.push("/trips/new");
      }}
    >
      <label htmlFor={id} className="mb-2.5 block text-[18px] leading-tight font-bold">
        {label}
      </label>
      <div className="flex flex-wrap gap-2">
        <Input
          id={id}
          autoComplete="off"
          maxLength={80}
          placeholder="Lisbon weekend"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="min-h-16 w-auto min-w-0 flex-[1000_1_240px] rounded-[18px] text-[21px] font-semibold"
        />
        <Button
          type="submit"
          variant="dark"
          size="lg"
          className="min-h-16 flex-[1_0_auto] px-7 text-[20px]"
        >
          Create a trip
        </Button>
      </div>
      <p className="m-0 mt-2.5 text-[16px] font-medium">
        Free to start. No app or password needed.
      </p>
    </form>
  );
}
