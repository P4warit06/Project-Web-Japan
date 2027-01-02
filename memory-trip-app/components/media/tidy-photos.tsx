"use client";

import Link from "next/link";
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { BinEntryDTO } from "@/features/bin/types";
import { byDay } from "@/features/media/taken-at";
import { MAX_PHOTOS_AT_ONCE, type TidyMemory, type TidyPhoto } from "@/features/media/types";
import type { TripHead } from "@/features/trips/types";
import { tryTranslate } from "@/lib/i18n";
import { BringBack, type BringBackAction } from "@/components/bin/bring-back";
import { binName, countLabel, formatDay, lineStyle } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { HeartButton, useHeart } from "@/components/ui/heart-button";
import { CloseIcon } from "@/components/ui/icons";
import { useRefocus, useSave, type SaveAction } from "@/components/ui/use-save";
import { HeartMark } from "./heart-mark";
import { DaySheet, DeleteSheet, MemorySheet, type TidyActions, type Whereabouts } from "./tidy-sheets";

const QUESTIONS = ["memory", "day", "delete"] as const;
type Question = (typeof QUESTIONS)[number];

const isBox = (el: EventTarget): el is HTMLInputElement => el instanceof HTMLInputElement && el.type === "checkbox";

/** All photos of a trip under their days, to tick them, and a bar at the lower edge with what can be done with them.
 *  `photos` has to stay the same object as long as it is the same list. */
export function TidyPhotos({
  trip,
  photos,
  memories,
  nothing,
  today,
  actions,
}: {
  trip: TripHead;
  photos: TidyPhoto[];
  memories: TidyMemory[];
  /** What the page says when there is no photo (any more). */
  nothing: string;
  today: string;
  actions: TidyActions;
}) {
  const t = useT();
  const locale = useLocale();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [question, setQuestion] = useState<Question | null>(null);
  const [done, setDone] = useState<({ what: string } & Whereabouts) | null>(null);
  const [round, setRound] = useState(0); // empty forms after each answer

  // Whoever is not on the page (any more) is not ticked either: nothing happens to a photo one does not see.
  const [shown, setShown] = useState(photos);
  if (shown !== photos) {
    setShown(photos);
    setTicked(new Set(photos.filter((photo) => ticked.has(photo.id)).map((photo) => photo.id)));
  }
  const chosen = photos.filter((photo) => ticked.has(photo.id));
  const count = countLabel(t, locale, "photos", chosen.length);

  const tick = useCallback((ids: string[], on: boolean) => {
    setDone(null);
    setTicked((before) => {
      const next = new Set(before);
      for (const id of ids) {
        if (!on) next.delete(id);
        else if (next.size < MAX_PHOTOS_AT_ONCE) next.add(id);
      }
      return next;
    });
  }, []);

  // What was ticked before JavaScript had loaded counts too. Until then only the browser knows of it.
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const early = [...(grid.current?.querySelectorAll<HTMLInputElement>("input:checked") ?? [])].map((box) => box.value);
    if (early.length > 0) tick(early, true);
  }, [tick]);

  // With a keyboard: from a photo to the bar without going through all the others, and back to the same photo.
  const bar = useRef<HTMLDivElement>(null);
  const lastBox = useRef<HTMLInputElement>(null);
  const toBar = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || !isBox(e.target)) return;
    e.preventDefault();
    lastBox.current = e.target;
    bar.current?.querySelector<HTMLElement>("[data-first] button")?.focus();
  };
  const toPhotos = (options?: FocusOptions) =>
    (lastBox.current?.isConnected ? lastBox.current : grid.current?.querySelector("input"))?.focus(options);
  /** The bar goes, and with it the button that has the focus. */
  const closeBar = () => {
    setTicked(new Set());
    setDone(null);
    toPhotos({ preventScroll: true });
  };

  const answer = useRef<HTMLParagraphElement>(null);
  const empty = useRef<HTMLParagraphElement>(null);
  const refocus = useRefocus(answer, empty);
  const onDone = (what: string, where?: Whereabouts) => {
    setTicked(new Set());
    setQuestion(null);
    setRound((n) => n + 1);
    setDone({ what, ...where });
    refocus();
  };
  const sheet = (own: Question) => ({ trip, photos: chosen, open: question === own, onClose: () => setQuestion(null), onDone });

  const days = useMemo(() => byDay(photos), [photos]);
  const titles = useMemo(() => new Map(memories.map(({ id, title }) => [id, title])), [memories]);
  const numbers = useMemo(() => new Map(photos.map(({ id }, i) => [id, i + 1])), [photos]);
  const altOf = ({ id, memoryId, loved }: TidyPhoto) => {
    let photo = t("media.alt", { title: trip.title, n: numbers.get(id)! });
    if (memoryId) photo = t("tidy.inMemory", { photo, memory: titles.get(memoryId) ?? "" });
    return loved ? t("hearts.altYours", { photo }) : photo;
  };

  return (
    <div style={lineStyle(trip.id)}>
      {photos.length === 0 ? (
        <p ref={empty} className="voice mt-8 mb-10 text-xl">
          {nothing}
        </p>
      ) : (
        <>
          <p className="mt-4 text-[0.9375rem] text-soft">
            {t("tidy.hint", { max: MAX_PHOTOS_AT_ONCE })} {t("tidy.ring")} <Ring className="inline-block align-[-0.2em]" />
            <span className="hidden pointer-fine:block">{t("tidy.keys")}</span>
          </p>
          <div ref={grid} onKeyDown={toBar} className="flex flex-col gap-6 pb-6">
            {days.map(({ day, photos: ofDay }) => (
              <Day
                key={day ?? "none"}
                name={day ? formatDay(day, locale, true) : t("media.noDay")}
                allTicked={ofDay.every((photo) => ticked.has(photo.id))}
                onTickAll={(on) => tick(ofDay.map((photo) => photo.id), on)}
              >
                {ofDay.map((photo) => (
                  <Tile
                    key={photo.id}
                    id={photo.id}
                    src={photo.thumbUrl}
                    alt={altOf(photo)}
                    inMemory={photo.memoryId !== null}
                    loved={photo.loved}
                    eager={numbers.get(photo.id)! <= FIRST_ROWS}
                    ticked={ticked.has(photo.id)}
                    onTick={tick}
                  />
                ))}
              </Day>
            ))}
          </div>
        </>
      )}
      <p role="status" className="sr-only">
        {chosen.length > 0 && t("tidy.ticked", { photos: count })}
      </p>
      {(chosen.length > 0 || done) && (
        <div
          ref={bar}
          onKeyDown={(e) => e.key === "Escape" && toPhotos()}
          className="sticky bottom-[calc(var(--tab-h)+env(safe-area-inset-bottom))] z-10 -mx-4 border-t border-rule bg-paper px-4 py-2 md:mx-0 md:px-0 lg:bottom-0"
        >
          {chosen.length > 0 ? (
            <WithTicked photos={chosen} count={count} setHearts={actions.setHearts} onAsk={setQuestion} onClear={closeBar} />
          ) : (
            <div className="flex min-h-11 items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                <p ref={answer} tabIndex={-1} role="status" className="font-medium [overflow-wrap:anywhere]">
                  {done?.what}{" "}
                  {done?.memoryId && (
                    <Link href={`/memories/${done.memoryId}`} className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
                      {t("media.fromMemory")}
                    </Link>
                  )}
                </p>
                {done?.entryId && (
                  <TakeBack
                    key={done.entryId}
                    id={done.entryId}
                    action={actions.bringBack}
                    onBack={(back) => {
                      setDone({ what: t("bin.done.back", { what: binName(t, back, locale) }) });
                      refocus();
                    }}
                  />
                )}
              </div>
              <button type="button" aria-label={t("media.dismiss")} className="btn btn-ghost -mr-2 shrink-0" onClick={closeBar}>
                <CloseIcon className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>
      )}
      <div key={round}>
        <MemorySheet {...sheet("memory")} memories={memories} actions={actions} />
        <DaySheet {...sheet("day")} today={today} action={actions.setDay} />
        <DeleteSheet {...sheet("delete")} action={actions.remove} />
      </div>
    </div>
  );
}

/** What can be done with the ticked photos. A heart asks nothing and keeps the ticks: the next tap takes it back. */
function WithTicked({
  photos,
  count,
  setHearts,
  onAsk,
  onClear,
}: {
  photos: TidyPhoto[];
  /** How many there are, in words. */
  count: string;
  setHearts: SaveAction;
  onAsk: (question: Question) => void;
  onClear: () => void;
}) {
  const t = useT();
  const heart = useHeart(setHearts, photos.every((photo) => photo.loved));
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" className="btn btn-ghost mr-auto -ml-2 !gap-1.5 text-ink" onClick={onClear}>
        <CloseIcon className="h-5 w-5" />
        {/* On a phone only the number, so that everything stands in one row. */}
        <span aria-hidden="true" className="tabular-nums sm:hidden">
          {photos.length}
        </span>
        <span className="tabular-nums max-sm:sr-only">{count}</span>
        <span className="text-accent max-sm:sr-only">{t("tidy.clear")}</span>
      </button>
      <div data-first>
        <HeartButton heart={heart} name="photo" ids={photos.map(({ id }) => id)} label={t("hearts.yours")} iconOnly />
      </div>
      {QUESTIONS.map((question) => (
        <button
          key={question}
          type="button"
          aria-haspopup="dialog"
          className={buttonClass(question === "delete" ? "quiet-danger" : "secondary", "min-w-11 !px-2.5 sm:!px-4")}
          onClick={() => onAsk(question)}
        >
          {t(question === "delete" ? "common.delete" : `tidy.${question}`)}
        </button>
      ))}
      {photos.length === MAX_PHOTOS_AT_ONCE && <p className="w-full text-[0.9375rem]">{t("tidy.most", { max: MAX_PHOTOS_AT_ONCE })}</p>}
      {heart.error && (
        <p role="alert" className="w-full font-medium text-danger">
          {tryTranslate(t, heart.error)}
        </p>
      )}
    </div>
  );
}

/** "Bring back", right after the deletion. */
function TakeBack({ id, action, onBack }: { id: string; action: BringBackAction; onBack: (back: BinEntryDTO) => void }) {
  const saving = useSave(action, { onSaved: (_sent, { back }) => back && onBack(back) });
  return <BringBack id={id} saving={saving} />;
}

const FIRST_ROWS = 20; // five rows on a phone

/** A station of the line, small: this photo belongs to a memory. */
function Ring({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`h-4 w-4 rounded-full border-4 border-[var(--line)] bg-paper outline-2 outline-paper ${className}`}
    />
  );
}

/** The name of the day stays at the upper edge while its photos go by. */
function Day({
  name,
  allTicked,
  onTickAll,
  children,
}: {
  name: string;
  allTicked: boolean;
  onTickAll: (on: boolean) => void;
  children: React.ReactNode;
}) {
  const t = useT();
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="sticky top-[env(safe-area-inset-top)] z-[1] flex items-center justify-between gap-3 bg-paper lg:top-[calc(var(--nav-h)+3px)]">
        <h2 id={id} className="text-[0.9375rem] font-semibold">
          {name}
        </h2>
        <button type="button" id={`${id}-all`} aria-labelledby={`${id}-all ${id}`} className="btn btn-ghost -mr-2" onClick={() => onTickAll(!allTicked)}>
          {t(allTicked ? "media.day.tickNone" : "media.day.tickAll")}
        </button>
      </div>
      <ul className="photo-grid gap-1.5 pt-0.5 [--most:4] sm:gap-2 sm:[--most:6]">{children}</ul>
    </section>
  );
}

/** One of up to 500: it draws itself again only when it is ticked itself. */
const Tile = memo(function Tile({
  id,
  src,
  alt,
  inMemory,
  loved,
  eager,
  ticked,
  onTick,
}: {
  id: string;
  src: string;
  alt: string;
  inMemory: boolean;
  loved: boolean;
  eager: boolean;
  ticked: boolean;
  onTick: (ids: string[], on: boolean) => void;
}) {
  return (
    <li className="aspect-square">
      <label className="tidy-tile">
        {/* plain <img>: photos need the session cookie, see Photo in photo.tsx */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" className="h-full w-full object-cover" />
        <span className="absolute top-0 left-0 flex bg-inherit p-1">
          <input type="checkbox" value={id} checked={ticked} onChange={(e) => onTick([id], e.target.checked)} className="h-5 w-5 outline-none" />
        </span>
        {loved && <HeartMark className="absolute top-1.5 right-1.5" />}
        {inMemory && <Ring className="absolute right-2 bottom-2" />}
      </label>
    </li>
  );
});
