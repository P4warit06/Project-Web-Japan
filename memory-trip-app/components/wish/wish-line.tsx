"use client";

import { useRef } from "react";
import type { WishDTO } from "@/features/wishes/types";
import { tryTranslate } from "@/lib/i18n";
import { useT } from "@/components/i18n/locale-provider";
import { whoWants } from "@/components/format";
import { MapLink, PlaceText } from "@/components/place/place-parts";
import { HeartIcon } from "@/components/ui/icons";
import { LineHead } from "@/components/ui/line-head";
import { firstError, useRefocus, useSave } from "@/components/ui/use-save";
import { TakeForm, type TripChoice } from "./take-form";
import type { WishActions } from "./wish-list";

/** One wish. Its marker is one's own heart, to tap on. */
export function WishLine({
  wish,
  me,
  trips,
  likelyTrip,
  isOpen,
  onOpen,
  onClose,
  onTaken,
  actions,
}: {
  wish: WishDTO;
  me: string;
  trips: TripChoice[];
  likelyTrip?: string;
  /** Is the form for taking it into a trip open? */
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onTaken: (trip: TripChoice) => void;
  actions: WishActions;
}) {
  const t = useT();
  const opener = useRef<HTMLAnchorElement>(null);
  const refocus = useRefocus(opener);
  const heart = useSave(actions.setHeart);
  const wasOn = wish.hearts.some(({ id }) => id === me);
  const isOn = heart.pending !== wasOn; // changes at the tap, and back if saving fails
  const error = heart.pending ? undefined : firstError(heart.state);
  const who = whoWants(t, wish, { id: me, wants: isOn });

  const open = (event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return; // a new tab is the browser's business
    event.preventDefault();
    onOpen();
  };

  return (
    <li id={`wish-${wish.id}`} className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-1 border-b border-rule py-4">
      <form {...heart.form}>
        <input type="hidden" name="id" value={wish.id} />
        <input type="hidden" name="on" value={String(!wasOn)} />
        <button
          type="submit"
          aria-pressed={isOn}
          aria-label={t("wishes.heart", { name: wish.name })}
          className="-mt-2 -ml-2.5 grid size-11 place-items-center rounded-full text-soft hover:bg-surface-2 aria-pressed:text-accent"
        >
          <HeartIcon className={isOn ? "fill-current" : ""} />
        </button>
      </form>
      <div className="min-w-0">
        <LineHead name={wish.name} t={t} headingLevel={2} editHref={`/places/wishes/${wish.id}/edit`} />
        <PlaceText place={wish} />
        {who && <p className="mt-1 text-[0.9375rem] text-soft [overflow-wrap:anywhere]">{who}</p>}
        {error && (
          <p role="alert" className="mt-1 font-medium text-danger">
            {tryTranslate(t, error)}
          </p>
        )}
        <div className="-mb-2 mt-1 flex flex-wrap gap-x-5">
          <MapLink place={wish} t={t} />
          {!isOpen && (
            <a
              ref={opener}
              href={`?${new URLSearchParams({ ...(likelyTrip && { trip: likelyTrip }), take: wish.id })}#wish-${wish.id}`}
              onClick={open}
              aria-label={`${t("wishes.take")}: ${wish.name}`}
              className="inline-flex min-h-11 items-center text-[0.9375rem] text-accent underline underline-offset-2"
            >
              {t("wishes.take")}
            </a>
          )}
        </div>
      </div>
      {isOpen && (
        <TakeForm
          wish={wish}
          trips={trips}
          likelyTrip={likelyTrip}
          action={actions.take}
          onTaken={onTaken}
          onClose={() => {
            onClose();
            refocus();
          }}
        />
      )}
    </li>
  );
}
