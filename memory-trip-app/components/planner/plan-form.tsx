"use client";

import { useEffect, useRef } from "react";
import { hasUnsaved } from "@/features/common/form-values";
import { initialFormState } from "@/features/common/types";
import type { PlanFormState, PlanItemDTO } from "@/features/plan/types";
import { useT } from "@/components/i18n/locale-provider";
import { formatClock } from "@/components/format";
import { buttonClass } from "@/components/ui/button";
import { FormFrame, SelectField, TextAreaField, TextField, useFieldError } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/submit-button";
import { useSave, type SaveAction } from "@/components/ui/use-save";
import { DeleteLine } from "./delete-line";

type Option = { value: string; label: string };
export type PlanAction = SaveAction<PlanFormState>;

/** The days to choose from, or for a trip with too many of them the first and the last one, and both in words. */
export type DayChoice = Option[] | { min: string; max: string; words: string };

/** What the fields hold for a line that is there already. */
const fieldsOf = (item: PlanItemDTO): Record<string, string> => ({
  title: item.title,
  note: item.note ?? "",
  day: item.day ?? "",
  startsAt: item.startsAt === null ? "" : formatClock(item.startsAt),
  placeId: item.place?.id ?? "",
});

/** On a long trip any day can be typed in, so a wrong one is a mistake in that field. On a short one the list holds
 *  only its days: then its dates have changed since the page was opened. */
function withDayError(state: PlanFormState, choice?: DayChoice): PlanFormState {
  if (state.formError !== "plan.noSuchDay" || !choice || Array.isArray(choice)) return state;
  return { ...state, formError: undefined, fieldErrors: { day: "plan.dayOutside" } };
}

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
  const was = item && fieldsOf(item);
  const val = (name: string) => state.values?.[name] ?? was?.[name] ?? "";
  const place = val("placeId");
  const note = val("note");
  return (
    <>
      <TextField
        name="title"
        label={t("plan.field.title")}
        defaultValue={val("title")}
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
          defaultValue={val("startsAt")}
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
  if (!Array.isArray(choice)) {
    return <TextField {...field} min={choice.min} max={choice.max} hint={choice.words} type="date" optional />;
  }
  if (choice.length === 0) return null; // the trip has no days
  return <SelectField {...field} options={[{ value: "", label: t("planner.noDay") }, ...choice]} />;
}

const panel = "relative z-10 my-2 rounded-[var(--radius-control)] border border-soft bg-surface p-4";

/** Closes a form. Its address is the page without a form, for when the JavaScript has not loaded. */
function CloseLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <a
      href="?"
      className={buttonClass("secondary")}
      onClick={(event) => {
        event.preventDefault();
        onClick();
      }}
    >
      {label}
    </a>
  );
}

/** Stays open after a line is added, empty and ready for the next one. */
export function AddForm({
  action,
  tripId,
  day,
  label,
  dayChoice,
  places,
  unsaved,
  onClose,
}: {
  action: PlanAction;
  tripId: string;
  /** Fixed day, or null for ideas. */
  day: string | null;
  label: string;
  /** Only when the page does not show all days: then this form can choose any. */
  dayChoice?: DayChoice;
  places: Option[];
  /** Somebody has tried to go on without saving. */
  unsaved: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const isDone = useRef(false);
  const { state, pending, form } = useSave(action, {
    onSaved: () => {
      box.current?.querySelector("form")?.reset();
      if (isDone.current) onClose();
    },
    onFailed: () => (isDone.current = false),
  });
  const shown = withDayError(state, dayChoice);

  useEffect(() => {
    if (state === initialFormState || state.fieldErrors) return; // FormFrame goes to the field with the error
    const title = box.current?.querySelector<HTMLInputElement>('input[name="title"]');
    if (!title) return;
    title.focus({ preventScroll: true });
    // Each new line pushes the form down, on a phone soon under the keyboard or the bottom bar.
    const seen = window.visualViewport;
    const end = seen ? seen.offsetTop + seen.height : window.innerHeight;
    const { top, bottom } = title.getBoundingClientRect();
    if (top < 0 || bottom > end - 80) title.scrollIntoView({ block: "start" });
  }, [state]);

  /** "Done" also saves what is still in the form. */
  const finish = () => {
    const form = box.current?.querySelector("form");
    if (!form || !hasUnsaved(form)) return onClose();
    isDone.current = true;
    form.requestSubmit();
  };

  return (
    <div ref={box} role="group" aria-label={label} className={`${panel} [&_input]:scroll-mt-40`}>
      <FormFrame {...form} state={shown} keep unsaved={unsaved}>
        <input type="hidden" name="tripId" value={tripId} />
        <Fields
          state={shown}
          places={places}
          dayField={
            dayChoice ? (
              <DayField state={shown} choice={dayChoice} init={day ?? ""} />
            ) : (
              <input type="hidden" name="day" value={day ?? ""} />
            )
          }
        />
        <div className="flex flex-wrap gap-3">
          <SubmitButton label={t("plan.save")} pendingLabel={t("common.saving")} pending={pending} />
          <CloseLink label={t("plan.done")} onClick={finish} />
        </div>
      </FormFrame>
      <p role="status" className="text-[0.9375rem] text-soft [overflow-wrap:anywhere] not-empty:mt-3">
        {state.saved && t("plan.saved", { title: state.saved.title })}
      </p>
    </div>
  );
}

/** Changing a line, moving it to another day, and deleting it. */
export function EditForm({
  update,
  remove,
  item,
  dayChoice,
  places,
  unsaved,
  onSaved,
  onDeleted,
  onClose,
}: {
  update: PlanAction;
  remove: PlanAction;
  item: PlanItemDTO & { date?: string };
  dayChoice: DayChoice;
  places: Option[];
  unsaved: boolean;
  onSaved: (saved: NonNullable<PlanFormState["saved"]>) => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const t = useT();
  // A day that the trip no longer has can stay as it is.
  const choice = item.date && Array.isArray(dayChoice) ? [{ value: item.day!, label: item.date }, ...dayChoice] : dayChoice;
  const { state, pending, form } = useSave(update, { onSaved: (_, { saved }) => saved && onSaved(saved) });
  const shown = withDayError(state, choice);
  return (
    <div role="group" aria-label={t("plan.change", { title: item.title })} className={panel}>
      <FormFrame {...form} state={shown} was={fieldsOf(item)} keep unsaved={unsaved}>
        <input type="hidden" name="id" value={item.id} />
        <Fields
          state={shown}
          item={item}
          places={places}
          dayField={<DayField state={shown} choice={choice} init={item.day ?? ""} />}
        />
        <div className="flex flex-wrap gap-3">
          <SubmitButton label={t("plan.saveChange")} pendingLabel={t("common.saving")} pending={pending} />
          <CloseLink label={t("common.cancel")} onClick={onClose} />
        </div>
      </FormFrame>
      <DeleteLine id={item.id} action={remove} onDeleted={onDeleted} />
    </div>
  );
}
