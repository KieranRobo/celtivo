"use client";

import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { addTraveller, errorMessage } from "../api";
import { MAX_NAME_LENGTH, type Traveller } from "../schema";
import { useTravellers } from "./traveller-provider";

/** Adds one person to the trip. */
export function AddNameForm({
  label,
  button,
  onAdded,
}: {
  label: string;
  button: string;
  onAdded?: (traveller: Traveller) => void;
}) {
  const id = useId();
  const { slug, update } = useTravellers();
  const [name, setName] = useState("");
  const add = useMutation({
    mutationFn: () => addTraveller(slug, name),
    onSuccess: (traveller) => {
      setName("");
      update((all) => [...all.filter((one) => one.id !== traveller.id), traveller]);
      onAdded?.(traveller);
    },
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() && !add.isPending) add.mutate();
      }}
    >
      <Field label={label} htmlFor={id} error={add.isError ? errorMessage(add.error) : undefined}>
        <div className="flex gap-2">
          <Input
            id={id}
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
          />
          <Button
            type="submit"
            variant="secondary"
            className="min-h-12 shrink-0 rounded-[16px]"
            disabled={!name.trim() || add.isPending}
          >
            {button}
          </Button>
        </div>
      </Field>
    </form>
  );
}
