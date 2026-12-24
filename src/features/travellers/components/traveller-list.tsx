"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { errorMessage, removeTraveller, renameTraveller } from "../api";
import { MAX_NAME_LENGTH, type Traveller } from "../schema";
import { AddNameForm } from "./add-name-form";
import { useTravellers } from "./traveller-provider";

/** Who's going. Anyone can change it, as there are no accounts to say who may. */
export function TravellerList() {
  const { travellers, you } = useTravellers();
  const [isEditing, setIsEditing] = useState(false);

  return (
    <section data-live="travellers" aria-labelledby="travellers" className="mt-8">
      <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
        <h2
          id="travellers"
          className="m-0 text-[11px] font-normal tracking-[0.1em] text-accent-700 uppercase"
        >
          Who&apos;s going
          {travellers.length > 0 && (
            <span className="ml-2.5 tracking-normal text-neutral-700 normal-case">
              {travellers.length === 1 ? "1 person" : `${travellers.length} people`}
            </span>
          )}
        </h2>
        <Button
          variant="ghost"
          className="min-h-9 text-[13px]"
          onClick={() => setIsEditing(!isEditing)}
        >
          {isEditing ? "Done" : travellers.length > 0 ? "Edit" : "Add people"}
        </Button>
      </div>

      {isEditing ? (
        <div className="flex flex-col gap-4 rounded-control border border-neutral-300 p-4">
          {travellers.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {travellers.map((traveller) => (
                <EditRow key={traveller.id} traveller={traveller} />
              ))}
            </ul>
          )}
          <AddNameForm label="Add someone" button="Add" />
        </div>
      ) : travellers.length === 0 ? (
        <p className="m-0 text-[14px] text-neutral-600">Nobody has been added yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {travellers.map(({ id, name }) => (
            <li
              key={id}
              className="max-w-full truncate rounded-full border border-neutral-300 px-3 py-1 text-[14px] text-neutral-900"
            >
              {name}
              {id === you?.id && <span className="text-neutral-600"> (you)</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EditRow({ traveller }: { traveller: Traveller }) {
  const { slug, update } = useTravellers();
  const [name, setName] = useState(traveller.name);
  const [isRemoving, setIsRemoving] = useState(false);
  const rename = useMutation({
    mutationFn: () => renameTraveller(slug, traveller.id, name),
    onSuccess: (renamed) => {
      setName(renamed.name);
      update((all) => all.map((one) => (one.id === renamed.id ? renamed : one)));
    },
  });
  const remove = useMutation({
    mutationFn: () => removeTraveller(slug, traveller.id),
    onSuccess: () => update((all) => all.filter((one) => one.id !== traveller.id)),
  });
  const error = rename.error ?? remove.error;
  const isChanged = name.trim() !== "" && name.trim() !== traveller.name;

  return (
    <li>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (isChanged && !rename.isPending) rename.mutate();
        }}
      >
        <Input
          aria-label={`Name of ${traveller.name}`}
          value={name}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
        {isChanged ? (
          <Button type="submit" className="shrink-0 px-4" disabled={rename.isPending}>
            Save
          </Button>
        ) : (
          <Button
            variant="secondary"
            className="shrink-0 px-4"
            aria-label={`Remove ${traveller.name}`}
            onClick={() => setIsRemoving(true)}
          >
            Remove
          </Button>
        )}
      </form>
      {isRemoving && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-neutral-700">
          <p className="m-0 min-w-0 flex-1 basis-52">
            Take {traveller.name} off the trip? What they added stays, but their forwarding address
            stops working.
          </p>
          <Button disabled={remove.isPending} onClick={() => remove.mutate()}>
            Yes, remove
          </Button>
          <Button variant="secondary" onClick={() => setIsRemoving(false)}>
            Keep
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="m-0 mt-1.5 text-xs text-danger-600">
          {errorMessage(error)}
        </p>
      )}
    </li>
  );
}
