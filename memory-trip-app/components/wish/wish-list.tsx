"use client";

import Link from "next/link";
import { useState } from "react";
import type { WishDTO } from "@/features/wishes/types";
import { useT } from "@/components/i18n/locale-provider";
import { EmptyState } from "@/components/ui/empty-state";
import { FocusedText } from "@/components/ui/focused-text";
import type { SaveAction } from "@/components/ui/use-save";
import type { TripChoice } from "./take-form";
import { WishLine } from "./wish-line";

export type WishActions = { setHeart: SaveAction; take: SaveAction };

/** All wishes. At most one form for taking a wish into a trip is open. */
export function WishList({
  wishes,
  me,
  trips,
  likelyTrip,
  taking,
  actions,
}: {
  wishes: WishDTO[];
  /** Whoever is signed in. */
  me: string;
  trips: TripChoice[];
  /** The one that is chosen in the form at first. */
  likelyTrip?: string;
  /** From the address (?take=): how the form opens without JavaScript. */
  taking?: string;
  actions: WishActions;
}) {
  const t = useT();
  // What both want stands on top when the page opens, and then every line stays where it is. Otherwise it would
  // jump away under the finger that has just put a heart on it.
  const [order] = useState(() => wishes.map(({ id }) => id));
  const [open, setOpen] = useState(taking);
  const [taken, setTaken] = useState<Record<string, { name: string; trip: TripChoice }>>({});

  const left = new Map(wishes.map((wish) => [wish.id, wish]));
  const addedSince = wishes.filter(({ id }) => !order.includes(id)).map(({ id }) => id);
  const lines = [...addedSince, ...order].map((id) => {
    const wish = left.get(id);
    if (taken[id]) return <TakenNote key={id} {...taken[id]} />;
    if (!wish) return null;
    return (
      <WishLine
        key={id}
        wish={wish}
        me={me}
        trips={trips}
        likelyTrip={likelyTrip}
        isOpen={open === id}
        onOpen={() => setOpen(id)}
        onClose={() => setOpen(undefined)}
        onTaken={(trip) => setTaken((before) => ({ ...before, [id]: { name: wish.name, trip } }))}
        actions={actions}
      />
    );
  });

  return (
    <div className="flex flex-col gap-6">
      {lines.some(Boolean) && <ul className="border-t border-rule">{lines}</ul>}
      {wishes.length === 0 && (
        <EmptyState
          title={t("wishes.empty.title")}
          body={t("wishes.empty.body")}
          action={{ href: "/places/wishes/new", label: t("wishes.new") }}
        />
      )}
    </div>
  );
}

/** Stands where the wish was. */
function TakenNote({ name, trip }: { name: string; trip: TripChoice }) {
  const t = useT();
  return (
    <li className="border-b border-rule py-4">
      <FocusedText className="[overflow-wrap:anywhere]">{t("wishes.taken", { name, trip: trip.title })}</FocusedText>
      <Link href={`/trips/${trip.id}`} className="-mb-2 inline-flex min-h-11 items-center text-accent underline underline-offset-2">
        {t("wishes.taken.open")}
      </Link>
    </li>
  );
}
