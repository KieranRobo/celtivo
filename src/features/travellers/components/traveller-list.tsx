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
    <section data-live="travellers" aria-labelledby="travellers" className="mb-9">
      <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
        <h2 id="travellers" className="m-0 text-[30px] tracking-[-0.03em]">
          Who&apos;s going
          {travellers.length > 0 && (
            <span className="ml-2.5 text-[16px] font-medium tracking-normal whitespace-nowrap">
              {travellers.length === 1 ? "1 person" : `${travellers.length} people`}
            </span>
          )}
        </h2>
        <Button variant="ghost" onClick={() => setIsEditing(!isEditing)}>
          {isEditing ? "Done" : travellers.length > 0 ? "Edit" : "Add people"}
        </Button>
      </div>

      {isEditing ? (
        <div className="flex flex-col gap-4 rounded-3xl border-2 border-neutral-300 p-4">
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
        <p className="m-0 text-[16px]">Nobody has been added yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {travellers.map(({ id, name }) => (
            <li
              key={id}
              className="max-w-full truncate rounded-full bg-neutral-200 px-4 py-1.5 text-[16px] font-bold"
            >
              {name}
              {id === you?.id && <span className="font-medium"> (you)</span>}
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
          <Button type="submit" className="shrink-0" disabled={rename.isPending}>
            Save
          </Button>
        ) : (
          <Button
            variant="secondary"
            className="shrink-0"
            aria-label={`Remove ${traveller.name}`}
            onClick={() => setIsRemoving(true)}
          >
            Remove
          </Button>
        )}
      </form>
      {isRemoving && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[15px]">
          <p className="m-0 min-w-0 flex-1 basis-52">
            Take {traveller.name} off the trip? What they added stays, but their forwarding address
            stops working.
          </p>
          <Button variant="dark" disabled={remove.isPending} onClick={() => remove.mutate()}>
            Yes, remove
          </Button>
          <Button variant="secondary" onClick={() => setIsRemoving(false)}>
            Keep
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="m-0 mt-1.5 text-[14px] text-danger-600">
          {errorMessage(error)}
        </p>
      )}
    </li>
  );
}
