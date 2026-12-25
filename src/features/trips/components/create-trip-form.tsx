"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, type SubmitEvent } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NamesInput } from "@/features/travellers/components/names-input";
import { saveTravellerId } from "@/features/travellers/identity";
import { splitNames } from "@/features/travellers/schema";
import { cn } from "@/lib/utils";

import { useCreateTrip } from "../api";
import { useTripDraft } from "../draft-store";
import { createTripSchema, type CreateTripInput } from "../schema";
import { useSteps } from "../use-steps";
import { TripPreview } from "./trip-preview";

const STEPS = [
  { question: "What's the trip called?", block: "bg-trip-other text-ink" },
  { question: "Where and when?", block: "bg-trip-stay text-neutral-100" },
  { question: "Who else is going?", block: "bg-trip-activity text-ink" },
];

/** Creates a trip, one question at a time. Only the first needs an answer. */
export function CreateTripForm() {
  const draftName = useTripDraft((state) => state.name);
  const setDraftName = useTripDraft((state) => state.setName);
  const router = useRouter();
  const createTrip = useCreateTrip();
  const { step, goTo, goBack, startAgain } = useSteps(STEPS.length);
  const { question, block } = STEPS[step - 1];

  const form = useForm<CreateTripInput>({
    resolver: zodResolver(createTripSchema),
    defaultValues: { name: draftName, destination: "", roughDates: "", you: "", others: [] },
  });

  /** A name typed under "Names" but not added to the list yet. */
  const [typedName, setTypedName] = useState("");

  // The draft rehydrates from sessionStorage after mount; pick it up if the
  // organiser hasn't started typing here yet.
  useEffect(() => {
    if (!form.formState.dirtyFields.name) form.setValue("name", draftName);
  }, [draftName, form]);

  // Next keeps this page in the background after leaving it. Once its trip exists, coming back should
  // offer a new one, so clear it on the way out.
  const clear = useEffectEvent(() => {
    createTrip.reset();
    form.reset({ name: "", destination: "", roughDates: "", you: "", others: [] });
    setDraftName("");
    startAgain();
  });
  const { isSuccess } = createTrip;
  useEffect(() => {
    if (isSuccess) return () => clear();
  }, [isSuccess]);

  // Straight to the next box to fill in. Not on arrival, when a phone's keyboard would hide the question.
  const formElement = useRef<HTMLFormElement>(null);
  const focusedStep = useRef(step);
  useEffect(() => {
    if (focusedStep.current === step) return;
    focusedStep.current = step;
    formElement.current?.querySelector("input")?.focus();
  }, [step]);

  const values = useWatch({ control: form.control });
  const { errors } = form.formState;
  // Either about the list as a whole or about one name in it.
  const othersError = errors.others?.message ?? errors.others?.find?.(Boolean)?.message;
  const isLast = step === STEPS.length;

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 1 && !(await form.trigger(["name", "you"], { shouldFocus: true }))) return;
    if (!isLast) return goTo(step + 1);

    // They needn't press Add for the last name to count.
    form.setValue("others", [...form.getValues("others"), ...splitNames(typedName)]);
    setTypedName("");
    await form.handleSubmit(
      (input) =>
        createTrip.mutate(input, {
          onSuccess: (trip) => {
            saveTravellerId(trip.slug, trip.yourId);
            router.push(`/trip/${trip.slug}`);
          },
        }),
      // Each problem is shown beside its box, so go to the first step that has one.
      (problems) => {
        if (problems.name || problems.you) goTo(1);
        else if (problems.destination || problems.roughDates) goTo(2);
      },
    )();
  }

  return (
    <div className="grid flex-1 gap-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <form
        ref={formElement}
        noValidate
        aria-labelledby="question"
        onSubmit={submit}
        className={cn(
          "flex flex-col gap-5 rounded-[30px] px-[clamp(20px,3.2vw,44px)] pt-6 pb-5 lg:pt-9 lg:pb-10",
          block,
        )}
      >
        <p className="m-0 text-[18px] leading-tight font-bold">
          {step} of {STEPS.length}
        </p>
        <h1 id="question" className="headline text-[clamp(52px,6.4vw,88px)]">
          {question}
        </h1>

        {step === 1 && (
          <>
            <Field label="Trip name" htmlFor="trip-name" error={errors.name?.message}>
              <Input
                id="trip-name"
                placeholder="Lisbon weekend"
                autoComplete="off"
                maxLength={80}
                enterKeyHint="next"
                aria-invalid={errors.name ? true : undefined}
                className={BIG_INPUT}
                {...form.register("name", {
                  onChange: (event) => setDraftName(event.target.value),
                })}
              />
            </Field>
            <Field label="Your name" htmlFor="your-name" error={errors.you?.message}>
              <Input
                id="your-name"
                placeholder="What the group calls you"
                autoComplete="given-name"
                enterKeyHint="next"
                aria-invalid={errors.you ? true : undefined}
                className={BIG_INPUT}
                {...form.register("you")}
              />
            </Field>
          </>
        )}

        {step === 2 && (
          <>
            <Field label="Where" htmlFor="trip-destination" error={errors.destination?.message}>
              <Input
                id="trip-destination"
                placeholder="Lisbon"
                autoComplete="off"
                maxLength={120}
                enterKeyHint="next"
                className={BIG_INPUT}
                {...form.register("destination")}
              />
            </Field>
            <Field label="When" htmlFor="trip-dates" error={errors.roughDates?.message}>
              <Input
                id="trip-dates"
                placeholder="Late May"
                autoComplete="off"
                maxLength={80}
                enterKeyHint="next"
                className={BIG_INPUT}
                {...form.register("roughDates")}
              />
            </Field>
            <p className="m-0 text-[17px] leading-[1.4]">
              A rough idea is fine. Leave them empty if you don&apos;t know.
            </p>
          </>
        )}

        {step === 3 && (
          <>
            <Field label="Names" htmlFor="other-travellers" error={othersError}>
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
            <p className="m-0 text-[17px] leading-[1.4] font-medium">
              Missed someone? They can add themselves from the link.
            </p>
          </>
        )}

        <div className="mt-auto flex flex-col gap-2 pt-4">
          <p role="status" className="m-0 text-[16px] font-bold empty:hidden">
            {createTrip.isError ? createTrip.error.message : null}
          </p>
          <Button
            type="submit"
            variant="dark"
            size="lg"
            className="min-h-16 text-[20px]"
            disabled={createTrip.isPending || createTrip.isSuccess}
          >
            {!isLast
              ? "Next"
              : createTrip.isPending || createTrip.isSuccess
                ? "Creating your trip…"
                : "Create this trip"}
          </Button>
          {step > 1 && (
            <Button
              variant="ghost"
              disabled={createTrip.isPending || createTrip.isSuccess}
              onClick={goBack}
            >
              Back
            </Button>
          )}
        </div>
      </form>

      <TripPreview
        name={values.name ?? ""}
        destination={values.destination ?? ""}
        roughDates={values.roughDates ?? ""}
        people={[values.you ?? "", ...(values.others ?? [])]}
      />
    </div>
  );
}

const BIG_INPUT = "min-h-[62px] rounded-[18px] text-[21px] font-semibold";
