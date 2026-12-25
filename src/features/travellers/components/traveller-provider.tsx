"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { useCheckTrip } from "@/features/trip-live/use-trip-status";

import { copyToCookie, saveTravellerId, useSavedTravellerId } from "../identity";
import { nameKey, type Traveller } from "../schema";
import { WhoAreYou } from "./who-are-you";

type TravellerContext = {
  slug: string;
  travellers: Traveller[];
  /** Who this browser is; null when it hasn't said, undefined until the page has loaded. */
  you: Traveller | null | undefined;
  /** Opens "Who are you?", even if they've said already. */
  ask: () => void;
  /** Runs something that needs a name, asking for one first if need be. */
  withTraveller: (run: (you: Traveller) => void) => void;
  /** Shows a saved change to the list at once, and brings the rest of the page up to date. */
  update: (change: (travellers: Traveller[]) => Traveller[]) => void;
};

const Context = createContext<TravellerContext | null>(null);

export function useTravellers(): TravellerContext {
  const context = useContext(Context);
  if (!context) throw new Error("useTravellers needs a TravellerProvider above it");
  return context;
}

type Asking = { then?: (you: Traveller) => void };

/** Knows who's on the trip and which of them this browser is, and asks when it doesn't. */
export function TravellerProvider({
  slug,
  travellers: fromServer,
  rememberedId,
  children,
}: {
  slug: string;
  travellers: Traveller[];
  /** Who this browser was the last time, as its cookie says. */
  rememberedId?: string;
  children: ReactNode;
}) {
  const checkTrip = useCheckTrip(slug);
  // Someone since taken off the list is asked once the browser has looked, like a new visitor.
  const isStillGoing = fromServer.some(({ id }) => id === rememberedId);
  const savedId = useSavedTravellerId(slug, isStillGoing ? rememberedId : undefined);
  // Also for browsers that picked a name before there was a cookie, or lost it.
  useEffect(() => {
    if (savedId && savedId !== rememberedId) copyToCookie(slug, savedId);
  }, [slug, savedId, rememberedId]);

  // The server's list wins whenever the page refreshes; until then, show changes made here.
  const [seen, setSeen] = useState(fromServer);
  const [travellers, setTravellers] = useState(fromServer);
  if (seen !== fromServer) {
    setSeen(fromServer);
    setTravellers(fromServer);
  }

  const [asking, setAsking] = useState<Asking | null>(null);
  const [isJustLooking, setIsJustLooking] = useState(false);

  // Someone taken off the list since their last visit is asked again.
  const you =
    savedId === undefined ? undefined : (travellers.find(({ id }) => id === savedId) ?? null);

  const update: TravellerContext["update"] = (change) => {
    setTravellers((all) =>
      change(all).toSorted((a, b) => nameKey(a.name).localeCompare(nameKey(b.name))),
    );
    checkTrip();
  };

  return (
    <Context
      value={{
        slug,
        travellers,
        you,
        ask: () => setAsking({}),
        withTraveller: (run) => (you ? run(you) : setAsking({ then: run })),
        update,
      }}
    >
      {children}
      <WhoAreYou
        isOpen={asking !== null || (you === null && !isJustLooking)}
        closeLabel={asking ? "Not now" : "Just looking"}
        onClose={() => {
          setAsking(null);
          setIsJustLooking(true);
        }}
        onPick={(traveller) => {
          saveTravellerId(slug, traveller.id);
          setAsking(null);
          asking?.then?.(traveller);
        }}
      />
    </Context>
  );
}
