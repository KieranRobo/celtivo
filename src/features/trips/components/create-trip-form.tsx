"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useState, type SubmitEvent } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NamesInput } from "@/features/travellers/components/names-input";
import { saveTravellerId } from "@/features/travellers/identity";
import { splitNames } from "@/features/travellers/schema";

import { useCreateTrip } from "../api";
import { useTripDraft } from "../draft-store";
import { createTripSchema, type CreateTripInput } from "../schema";
import { EXAMPLE_TRIP_NAME, slugify, tripTitle } from "../slug";

const nextSteps = [
  {
    n: "1",
    title: "The group joins",
    copy: "They tap the link, pick their name, and they are in. No app, no password.",
  },
  {
    n: "2",
    title: "Shortlist and vote",
    copy: "Add stays from anywhere. Celtivo prices them per person automatically.",
  },
  {
    n: "3",
    title: "Money handles itself",
    copy: "Each friend pays their own share to the booking. Reminders included.",
  },
];

export function CreateTripForm() {
  const draftName = useTripDraft((state) => state.name);
  const setDraftName = useTripDraft((state) => state.setName);
  const router = useRouter();
  const createTrip = useCreateTrip();

  const form = useForm<CreateTripInput>({
    resolver: zodResolver(createTripSchema),
    defaultValues: { name: draftName, destination: "", roughDates: "", you: "", others: [] },
  });

  /** A name typed under "Who else" but not added to the list yet. */
  const [typedName, setTypedName] = useState("");

  // The draft rehydrates from sessionStorage after mount; pick it up if the
  // organiser hasn't started typing here yet.
  useEffect(() => {
    if (!form.formState.dirtyFields.name) form.setValue("name", draftName);
  }, [draftName, form]);

  const name = useWatch({ control: form.control, name: "name" }) ?? "";
  const title = tripTitle(name);
  const inviteUrl = `celtivo.com/join/${slugify(title)}`;
  const { errors } = form.formState;
  // Either about the list as a whole or about one name in it.
  const othersError = errors.others?.message ?? errors.others?.find?.(Boolean)?.message;

  function submit(event: SubmitEvent<HTMLFormElement>) {
    // They needn't press Add for the last name to count.
    form.setValue("others", [...form.getValues("others"), ...splitNames(typedName)]);
    setTypedName("");
    return form.handleSubmit((values) =>
      createTrip.mutate(values, {
        onSuccess: (trip) => {
          saveTravellerId(trip.slug, trip.yourId);
          router.push(`/trip/${trip.slug}`);
        },
      }),
    )(event);
  }

  return (
    <div className="grid lg:grid-cols-2">
      <form noValidate className="px-[clamp(28px,4vw,56px)] pt-11 pb-12" onSubmit={submit}>
        <h1 className="m-0 mb-2.5 text-[32px] leading-[1.14] tracking-[-0.018em] text-neutral-900">
          Let&apos;s make it real
        </h1>
        <p className="mb-8 max-w-[44ch] text-[15px] leading-[25px] text-neutral-700">
          A few things now, the rest when the group shows up.
        </p>

        <Field
          label="Trip name"
          htmlFor="trip-name"
          error={errors.name?.message}
          className="mb-[22px]"
        >
          <Input
            id="trip-name"
            placeholder={EXAMPLE_TRIP_NAME}
            autoComplete="off"
            aria-invalid={errors.name ? true : undefined}
            className="min-h-[46px] text-[17px]"
            {...form.register("name", { onChange: (event) => setDraftName(event.target.value) })}
          />
        </Field>

        <div className="mb-[22px] grid gap-4 sm:grid-cols-2">
          <Field label="Where to" hint="optional" htmlFor="trip-destination">
            <Input
              id="trip-destination"
              placeholder="Chamonix, France"
              {...form.register("destination")}
            />
          </Field>
          <Field label="Rough dates" hint="optional" htmlFor="trip-dates">
            <Input
              id="trip-dates"
              placeholder="Early February 2027"
              {...form.register("roughDates")}
            />
          </Field>
        </div>

        <Field
          label="Your name"
          htmlFor="your-name"
          error={errors.you?.message}
          className="mb-[22px]"
        >
          <Input
            id="your-name"
            placeholder="What the group calls you"
            autoComplete="given-name"
            aria-invalid={errors.you ? true : undefined}
            {...form.register("you")}
          />
        </Field>

        <Field
          label="Who else is going?"
          hint="add the rest later if you like"
          htmlFor="other-travellers"
          error={othersError}
          className="mb-[26px]"
        >
          <Controller
            control={form.control}
            name="others"
            render={({ field }) => (
              <NamesInput
                id="other-travellers"
                names={field.value}
                onNamesChange={(names) => {
                  form.clearErrors("others");
                  field.onChange(names);
                }}
                typed={typedName}
                onTypedChange={setTypedName}
                isInvalid={othersError !== undefined}
              />
            )}
          />
        </Field>

        <div className="mb-[26px] rule-fade" />

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            size="lg"
            className="px-[22px]"
            disabled={createTrip.isPending || createTrip.isSuccess}
          >
            {createTrip.isSuccess ? `${createTrip.data.name} created` : `Create ${title}`}
          </Button>
          <span role="status" className="text-[12.5px] text-neutral-600">
            {createTrip.isError
              ? createTrip.error.message
              : createTrip.isSuccess
                ? "Opening your trip…"
                : "You'll get a link to share on the next screen."}
          </span>
        </div>
      </form>

      <aside className="bg-section bg-[radial-gradient(600px_300px_at_90%_-10%,var(--color-section-glow),transparent_66%)] px-[clamp(24px,3vw,40px)] pt-11 pb-12">
        <h2 className="mb-5 block font-sans text-[11px] font-normal tracking-[0.1em] text-accent-300 uppercase">
          Then, all at once
        </h2>
        <ol className="m-0 list-none p-0">
          {nextSteps.map((step) => (
            <li key={step.n} className="flex gap-3 pb-5">
              <span
                aria-hidden="true"
                className="grid size-[22px] flex-none place-items-center rounded-full bg-accent-500 text-[11px] text-accent-900 tabular-nums"
              >
                {step.n}
              </span>
              <div>
                <p className="m-0 mb-[3px] text-[14.5px] leading-[21px] font-medium text-neutral-100">
                  {step.title}
                </p>
                <p className="m-0 text-[13px] leading-5 text-[color-mix(in_srgb,var(--color-neutral-100)_74%,transparent)]">
                  {step.copy}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex items-end gap-3 rounded-control border border-section-ghost bg-[color-mix(in_srgb,var(--color-neutral-100)_12%,transparent)] p-3.5">
          <div className="min-w-0 flex-1">
            <p className="m-0 mb-2 text-xs text-[color-mix(in_srgb,var(--color-neutral-100)_70%,transparent)]">
              Invite link, ready to paste
            </p>
            <p className="m-0 text-[13px] break-all text-accent-300 tabular-nums">{inviteUrl}</p>
          </div>
        </div>
      </aside>
    </div>
  );
}
