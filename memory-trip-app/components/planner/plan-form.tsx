"use client";

import { useEffect, useRef } from "react";
import { initialPlanState, type PlanFormState, type PlanItemDTO } from "@/features/plan/types";
import { tryTranslate } from "@/lib/i18n";
import { useT } from "@/components/i18n/locale-provider";
import { formatClock } from "@/components/format";
import { FormFrame, SelectField, TextAreaField, TextField, useFieldError } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFormAction } from "@/components/ui/use-save";

type Option = { value: string; label: string };
export type PlanAction = (prev: PlanFormState, formData: FormData) => Promise<PlanFormState>;

/** The days to choose from, or for a trip with too many of them the first and the last one. */
export type DayChoice = Option[] | { min: string; max: string };

function Fields({
  state,
  item,
  dayField,
  places,
}: {
  state: PlanFormState;
  item?: PlanItemDTO;
  dayField: React.ReactNode;
  places: Option[];
}) {
  const t = useT();
  const err = useFieldError(state);
  const val = (name: string, init = "") => state.values?.[name] ?? init;
  const place = val("placeId", item?.place?.id);
  const note = val("note", item?.note ?? "");
  return (
    <>
      <TextField
        name="title"
        label={t("plan.field.title")}
        defaultValue={val("title", item?.title)}
        error={err("title")}
        maxLength={120}
        placeholder={t("plan.field.titlePlaceholder")}
        autoComplete="off"
        autoFocus
      />
      {dayField}
      <div className={places.length > 0 ? "grid grid-cols-2 gap-3" : ""}>
        <TextField
          name="startsAt"
          type="time"
          label={t("plan.field.time")}
          optional
          defaultValue={val("startsAt", item?.startsAt == null ? "" : formatClock(item.startsAt))}
          error={err("startsAt")}
        />
        {places.length > 0 && (
          <SelectField
            name="placeId"
            label={t("plan.field.place")}
            optional
            defaultValue={place}
            options={[{ value: "", label: t("plan.noPlace") }, ...places]}
            error={err("placeId")}
          />
        )}
      </div>
      <details
        open={Boolean(note || err("note"))}
        className="rounded-[var(--radius-control)] border border-rule px-4 py-1"
      >
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">{t("plan.writeNote")}</summary>
        <div className="pt-2 pb-4">
          <TextAreaField name="note" label={t("places.field.note")} optional defaultValue={note} error={err("note")} />
        </div>
      </details>
    </>
  );
}

function DayField({
  state,
  choice,
  init,
}: {
  state: PlanFormState;
  choice: DayChoice;
  init: string;
}) {
  const t = useT();
  const field = {
    name: "day",
    label: t("plan.field.day"),
    defaultValue: state.values?.day ?? init,
    error: useFieldError(state)("day"),
  };
  if (!Array.isArray(choice)) return <TextField {...field} {...choice} type="date" optional />;
  if (choice.length === 0) return null; // the trip has no days
  return <SelectField {...field} options={[{ value: "", label: t("planner.noDay") }, ...choice]} />;
}

const panel = "relative z-10 my-2 rounded-[var(--radius-control)] border border-soft bg-surface p-4";

/** Stays open after a line is added, empty and ready for the next one. */
export function AddForm({
  action,
  tripId,
  day,
  label,
  dayChoice,
  places,
  closeLink,
}: {
  action: PlanAction;
  tripId: string;
  /** Fixed day, or null for ideas. */
  day: string | null;
  label: string;
  /** Only when the page does not show all days: then this form can choose any. */
  dayChoice?: DayChoice;
  places: Option[];
  closeLink: React.ReactNode;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [state, formAction] = useFormAction(action, initialPlanState);

  useEffect(() => {
    if (state === initialPlanState || state.fieldErrors) return; // FormFrame goes to the field with the error
    const title = box.current?.querySelector<HTMLInputElement>('input[name="title"]');
    if (!title) return;
    title.focus({ preventScroll: true });
    // Each new line pushes the form down, on a phone soon under the keyboard or the bottom bar.
    const seen = window.visualViewport;
    const end = seen ? seen.offsetTop + seen.height : window.innerHeight;
    const { top, bottom } = title.getBoundingClientRect();
    if (top < 0 || bottom > end - 80) title.scrollIntoView({ block: "start" });
  }, [state]);

  return (
    <div ref={box} role="group" aria-label={label} className={`${panel} [&_input]:scroll-mt-40`}>
      <FormFrame action={formAction} state={state}>
        <input type="hidden" name="tripId" value={tripId} />
        <Fields
          state={state}
          places={places}
          dayField={
            dayChoice ? (
              <DayField state={state} choice={dayChoice} init={day ?? ""} />
            ) : (
              <input type="hidden" name="day" value={day ?? ""} />
            )
          }
        />
        <div className="flex flex-wrap gap-3">
          <SubmitButton label={t("plan.save")} pendingLabel={t("common.saving")} />
          {closeLink}
        </div>
      </FormFrame>
      <p role="status" className="text-[0.9375rem] text-soft [overflow-wrap:anywhere] not-empty:mt-3">
        {state.saved && t("plan.saved", { title: state.saved.title })}
      </p>
    </div>
  );
}

/** Changing a line, moving it to another day, and deleting it: that takes a second tap in another place. */
export function EditForm({
  update,
  remove,
  state,
  problem,
  item,
  dayChoice,
  places,
  closeLink,
}: {
  update: (formData: FormData) => void;
  remove: (formData: FormData) => void;
  state: PlanFormState;
  /** Why the line could not be deleted. */
  problem?: string;
  item: PlanItemDTO & { date?: string };
  dayChoice: DayChoice;
  places: Option[];
  closeLink: React.ReactNode;
}) {
  const t = useT();
  // A day that the trip no longer has can stay as it is.
  const choice = item.date && Array.isArray(dayChoice) ? [{ value: item.day!, label: item.date }, ...dayChoice] : dayChoice;
  return (
    <div role="group" aria-label={t("plan.change", { title: item.title })} className={panel}>
      <FormFrame action={update} state={state}>
        <input type="hidden" name="id" value={item.id} />
        <Fields
          state={state}
          item={item}
          places={places}
          dayField={<DayField state={state} choice={choice} init={item.day ?? ""} />}
        />
        <div className="flex flex-wrap gap-3">
          <SubmitButton label={t("plan.saveChange")} pendingLabel={t("common.saving")} />
          {closeLink}
        </div>
      </FormFrame>
      <details className="mt-4 border-t border-rule pt-2">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-danger">
          {t("plan.delete")}
        </summary>
        <form action={remove} className="pt-1 pb-2">
          <input type="hidden" name="id" value={item.id} />
          <SubmitButton label={t("plan.delete.confirm")} pendingLabel={t("common.deleting")} variant="danger" />
          {problem && (
            <p role="alert" className="mt-3 font-medium text-danger">
              {tryTranslate(t, problem)}
            </p>
          )}
        </form>
      </details>
    </div>
  );
}
