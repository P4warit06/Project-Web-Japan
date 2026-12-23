"use client";

import { useActionState, useId } from "react";
import { initialFormState, type FormState } from "@/features/common/types";
import { tryTranslate } from "@/lib/i18n";
import { useT } from "@/components/i18n/locale-provider";

/** A switch that saves at once. It posts the state it should get, not "the other way round", so a
 *  double tap does no harm. */
export function SaveSwitch({
  action,
  id,
  on,
  label,
  hint,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  /** What is switched, for an action that needs to know. */
  id?: string;
  on: boolean;
  label: string;
  hint: string;
}) {
  const t = useT();
  const hintId = useId();
  const [state, formAction, pending] = useActionState(action, initialFormState);
  const shown = pending ? !on : on; // moves at the tap, and back if saving fails
  return (
    <form action={formAction} className="max-w-[36rem]">
      {id && <input type="hidden" name="id" value={id} />}
      <input type="hidden" name="on" value={String(!on)} />
      <button
        type="submit"
        role="switch"
        aria-checked={shown}
        aria-describedby={hintId}
        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-4 py-1.5 text-left font-semibold"
      >
        {label}
        <span
          aria-hidden="true"
          className={`flex h-7 w-12 shrink-0 items-center rounded-full border-2 p-0.5 transition-colors ${
            shown ? "justify-end border-ink bg-ink" : "border-soft bg-surface"
          }`}
        >
          <span className={`size-5 rounded-full ${shown ? "bg-paper" : "bg-soft"}`} />
        </span>
      </button>
      <p id={hintId} className="text-[0.9375rem] text-soft">
        {hint}
      </p>
      {state.formError && !pending && (
        <p role="alert" className="mt-2 font-medium text-danger">
          {tryTranslate(t, state.formError)}
        </p>
      )}
    </form>
  );
}
