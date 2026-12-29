"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { MOODS, type MemoryDTO } from "@/features/memories/types";
import { useT } from "@/components/i18n/locale-provider";
import { toDateTimeInput } from "@/components/format";
import { buttonClass } from "@/components/ui/button";
import { FormFrame, SelectField, TextAreaField, TextField, useFieldError } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/submit-button";
import { useSave, type SaveAction } from "@/components/ui/use-save";

function localNowForInput(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function MemoryForm({
  action,
  memory,
  tripId,
  tripOptions,
  cancelHref,
}: {
  action: SaveAction;
  /** Editing: existing memory. */
  memory?: MemoryDTO;
  /** Fixed trip (edit) or the preselected one (new). */
  tripId: string;
  /** New memory: choose the trip. Omit to keep the trip fixed. */
  tripOptions?: { value: string; label: string }[];
  cancelHref: string;
}) {
  const t = useT();
  const { state, pending, form } = useSave(action);
  const err = useFieldError(state);
  const was: Record<string, string> | undefined = memory && {
    title: memory.title,
    content: memory.content,
    happenedAt: toDateTimeInput(memory.happenedAt),
    mood: memory.mood ?? "",
    tags: memory.tags.join(", "),
  };
  const val = (field: string) => state.values?.[field] ?? was?.[field] ?? "";
  const when = val("happenedAt");
  const whenRef = useRef<HTMLInputElement>(null);

  // New memories start at the phone's own clock. The server cannot know the viewer's
  // local time, so this is set after hydration (and only if the field is still empty).
  useEffect(() => {
    const el = whenRef.current;
    if (el && !el.value && !when) el.value = localNowForInput();
  }, [when]);

  const mood = val("mood");
  return (
    <FormFrame {...form} state={state} was={was}>
      {memory && <input type="hidden" name="id" value={memory.id} />}
      {tripOptions ? (
        <SelectField
          name="tripId"
          label={t("memories.field.trip")}
          defaultValue={state.values?.tripId ?? tripId}
          options={tripOptions}
          error={err("tripId")}
        />
      ) : (
        <input type="hidden" name="tripId" value={tripId} />
      )}
      <TextField
        name="title"
        label={t("memories.field.title")}
        defaultValue={val("title")}
        error={err("title")}
        maxLength={120}
        placeholder={t("memories.field.titlePlaceholder")}
      />
      <TextAreaField
        name="content"
        label={t("memories.field.content")}
        rows={7}
        defaultValue={val("content")}
        error={err("content")}
        placeholder={t("memories.field.contentPlaceholder")}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="happenedAt" className="font-medium">
          {t("memories.field.happenedAt")}
        </label>
        <input
          ref={whenRef}
          id="happenedAt"
          name="happenedAt"
          type="datetime-local"
          defaultValue={when}
          className="control"
          aria-invalid={err("happenedAt") ? true : undefined}
          aria-describedby={err("happenedAt") ? "happenedAt-error" : undefined}
        />
        {err("happenedAt") && (
          <p id="happenedAt-error" className="text-sm font-medium text-danger">
            {err("happenedAt")}
          </p>
        )}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 font-medium">
          {t("memories.field.mood")}
          <span className="ml-2 font-normal text-soft">{t("form.optional")}</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {[null, ...MOODS].map((m) => (
            <label key={m ?? "none"} className="relative">
              <input
                type="radio"
                name="mood"
                value={m ?? ""}
                defaultChecked={mood === (m ?? "")}
                className="chip-input sr-only"
              />
              <span className="chip">{m ? t(`mood.${m}`) : t("mood.none")}</span>
            </label>
          ))}
        </div>
        {err("mood") && <p className="text-sm font-medium text-danger">{err("mood")}</p>}
      </fieldset>
      <TextField
        name="tags"
        label={t("memories.field.tags")}
        hint={t("memories.field.tagsHint")}
        optional
        defaultValue={val("tags")}
        error={err("tags")}
      />
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link href={cancelHref} className={buttonClass("secondary")}>
          {t("common.cancel")}
        </Link>
        <SubmitButton label={t("memories.save")} pendingLabel={t("common.saving")} pending={pending} />
      </div>
    </FormFrame>
  );
}
