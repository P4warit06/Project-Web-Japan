"use client";

import { useState } from "react";
import { WAS } from "@/features/common/form-values";
import { likelyMemory, NEW_MEMORY, oldestMoment } from "@/features/media/likely-memory";
import { NO_MEMORY, type TidyFormState, type TidyMemory, type TidyPhoto } from "@/features/media/types";
import type { TripHead } from "@/features/trips/types";
import { tryTranslate } from "@/lib/i18n";
import { countLabel, formatDay, toDateTimeInput } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { FormFrame, TextAreaField, TextField, useFieldError } from "@/components/ui/fields";
import { Sheet } from "@/components/ui/sheet";
import { SubmitButton } from "@/components/ui/submit-button";
import { firstError, useSave, type SaveAction } from "@/components/ui/use-save";
import { DayChoice } from "./day-choice";

export type TidyActions = {
  putInto: SaveAction<TidyFormState>;
  writeMemory: SaveAction<TidyFormState>;
  setDay: SaveAction;
  remove: SaveAction<TidyFormState>;
};

type Props = {
  trip: TripHead;
  /** The ticked ones. */
  photos: TidyPhoto[];
  open: boolean;
  onClose: () => void;
  /** With what has been done, in words. */
  onDone: (what: string, memoryId?: string) => void;
};

/** What each of these forms says about the photos: which ones, and in which memory they were. */
function TickedFields({ trip, photos }: Pick<Props, "trip" | "photos">) {
  const was = photos.flatMap((photo) => (photo.memoryId ? [[photo.id, photo.memoryId]] : []));
  return (
    <>
      <input type="hidden" name="tripId" value={trip.id} />
      <input type="hidden" name={WAS} value={JSON.stringify(Object.fromEntries(was))} />
      {photos.map((photo) => (
        <input key={photo.id} type="hidden" name="photo" value={photo.id} />
      ))}
    </>
  );
}

function Buttons({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const t = useT();
  return (
    <div className="mt-1 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
      <button type="button" className={buttonClass("secondary")} onClick={onClose}>
        {t("common.cancel")}
      </button>
      {children}
    </div>
  );
}

/** One question, "which memory?", with two more answers than there are memories: a new one, and none. */
export function MemorySheet({ memories, actions, ...props }: Props & { memories: TidyMemory[]; actions: TidyActions }) {
  const { trip, photos, open, onClose, onDone } = props;
  const t = useT();
  const locale = useLocale();
  const count = (some: TidyPhoto[]) => countLabel(t, locale, "photos", some.length);

  // Where all of them are already is not among the answers.
  const others = memories.filter((memory) => !photos.every((photo) => photo.memoryId === memory.id));
  const options = [
    { value: NEW_MEMORY, label: t("tidy.memory.new") },
    ...others.map(({ id, title, happenedAt }) => ({ value: id, label: `${formatDay(happenedAt, locale)}: ${title}` })),
    ...(photos.some((photo) => photo.memoryId) ? [{ value: NO_MEMORY, label: t("tidy.memory.none") }] : []),
  ];
  const [picked, setPicked] = useState("");
  const choice = options.some(({ value }) => value === picked) ? picked : likelyMemory(photos, others);
  const isNew = choice === NEW_MEMORY;
  const fromOthers = photos.filter((photo) => photo.memoryId && photo.memoryId !== choice);

  const { state, pending, form } = useSave(isNew ? actions.writeMemory : actions.putInto, {
    onSaved: (sent, { memoryId }) => {
      const title = isNew ? String(sent.get("title")).trim() : memories.find(({ id }) => id === choice)?.title;
      if (title === undefined) onDone(t("tidy.done.out", { photos: count(photos) }));
      else onDone(t("tidy.done.in", { photos: count(photos), title }), isNew ? memoryId : choice);
    },
  });
  const err = useFieldError(state);
  return (
    <Sheet open={open} onClose={onClose} title={t("tidy.memory.title", { photos: count(photos) })}>
      <FormFrame {...form} state={state}>
        {open && <TickedFields trip={trip} photos={photos} />}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="into" className="font-medium">
            {t("tidy.memory")}
          </label>
          <select
            id="into"
            name="into"
            value={choice}
            onChange={(e) => setPicked(e.target.value)}
            className="control"
            aria-invalid={err("into") ? true : undefined}
            aria-describedby={err("into") ? "into-error" : undefined}
          >
            {choice === "" && <option value="">{t("tidy.memory.choose")}</option>}
            {options.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {err("into") && (
            <p id="into-error" className="text-sm font-medium text-danger">
              {err("into")}
            </p>
          )}
        </div>
        {/* Hidden, not taken away: what is typed here stays while somebody looks through the other answers. */}
        <div hidden={!isNew} className="flex flex-col gap-5 [&[hidden]]:hidden">
          <TextField
            name="title"
            label={t("memories.field.title")}
            maxLength={120}
            placeholder={t("memories.field.titlePlaceholder")}
            error={err("title")}
          />
          <TextAreaField
            name="content"
            label={t("memories.field.content")}
            rows={4}
            placeholder={t("memories.field.contentPlaceholder")}
            error={err("content")}
          />
          <TextField
            name="happenedAt"
            type="datetime-local"
            label={t("memories.field.happenedAt")}
            defaultValue={toDateTimeInput(oldestMoment(photos))}
            error={err("happenedAt")}
          />
        </div>
        {choice !== NO_MEMORY && choice !== "" && fromOthers.length > 0 && (
          <p className="note">{t("tidy.memory.moves", { photos: count(fromOthers) })}</p>
        )}
        <Buttons onClose={onClose}>
          {photos.length > 0 && (
            <SubmitButton
              label={t(isNew ? "memories.save" : choice === NO_MEMORY ? "tidy.memory.takeOut" : "tidy.memory.putIn")}
              pendingLabel={t("common.saving")}
              pending={pending}
            />
          )}
        </Buttons>
      </FormFrame>
    </Sheet>
  );
}

export function DaySheet({ today, action, ...props }: Props & { today: string; action: SaveAction }) {
  const { trip, photos, open, onClose, onDone } = props;
  const t = useT();
  const locale = useLocale();
  const count = countLabel(t, locale, "photos", photos.length);
  const { state, pending, form } = useSave(action, {
    onSaved: (sent) => onDone(t("media.day.saved", { photos: count, day: formatDay(String(sent.get("day")), locale, true) })),
  });
  const error = pending ? undefined : firstError(state);
  return (
    <Sheet open={open} onClose={onClose} title={t("tidy.day.title", { photos: count })}>
      <form {...form} className="flex flex-col gap-5">
        {open && <TickedFields trip={trip} photos={photos} />}
        <DayChoice trip={trip} today={today} />
        {error && (
          <p role="alert" className="font-medium text-danger">
            {tryTranslate(t, error)}
          </p>
        )}
        <Buttons onClose={onClose}>
          {photos.length > 0 && <SubmitButton label={t("media.day.save")} pendingLabel={t("common.saving")} pending={pending} />}
        </Buttons>
      </form>
    </Sheet>
  );
}

export function DeleteSheet({ action, ...props }: Props & { action: SaveAction<TidyFormState> }) {
  const { trip, photos, open, onClose, onDone } = props;
  const t = useT();
  const locale = useLocale();
  const count = countLabel(t, locale, "photos", photos.length);
  const inMemories = photos.filter((photo) => photo.memoryId).length;
  const { state, pending, form } = useSave(action, { onSaved: () => onDone(t("tidy.done.deleted", { photos: count })) });
  const error = pending ? undefined : firstError(state);
  return (
    <Sheet open={open} onClose={onClose} title={t("tidy.delete.title", { photos: count })}>
      <form {...form} className="flex flex-col gap-5">
        {open && <TickedFields trip={trip} photos={photos} />}
        <div className="text-soft">
          <p>{t("tidy.delete.body")}</p>
          {inMemories > 0 && <p className="mt-2 font-medium text-ink">{t("tidy.delete.inMemory", { photos: countLabel(t, locale, "photos", inMemories) })}</p>}
        </div>
        {error && (
          <p role="alert" className="font-medium text-danger">
            {tryTranslate(t, error)}
          </p>
        )}
        <Buttons onClose={onClose}>
          {photos.length > 0 && (
            <SubmitButton label={t("tidy.delete.confirm", { photos: count })} pendingLabel={t("common.deleting")} variant="danger" pending={pending} />
          )}
        </Buttons>
      </form>
    </Sheet>
  );
}
