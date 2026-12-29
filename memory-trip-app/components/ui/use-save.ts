"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useEffect, useReducer, useState, useTransition } from "react";
import { rawFormValues } from "@/features/common/form-values";
import { initialFormState, type FormState } from "@/features/common/types";

export type SaveAction = (prev: FormState, formData: FormData) => Promise<FormState>;

/** Without a connection an action throws, and the error page would take the place of the form and what was typed. */
async function save<S extends FormState>(
  action: (prev: S, form: FormData) => Promise<S | FormState>,
  prev: S,
  form: FormData,
): Promise<S | FormState> {
  try {
    return await action(prev, form);
  } catch (err) {
    unstable_rethrow(err); // on to another page: the saved trip, or the login page
    return { ok: false, formError: "errors.notSaved", values: rawFormValues(form) };
  }
}

/** useActionState for a form with typed text: when there is no connection, it says so and keeps the text. */
export function useFormAction<S extends FormState>(action: (prev: S, form: FormData) => Promise<S>, initial: Awaited<S>) {
  return useActionState((prev: S, form: FormData) => save(action, prev, form) as Promise<S>, initial);
}

/** A form that saves while the page stays as it is: what is typed is not lost when saving fails, and the next
 *  thing can be typed meanwhile. Until JavaScript has loaded, the browser sends the form in its own way.
 *  Use it as `<form {...form}>`. */
export function useSave(
  action: SaveAction,
  {
    queue = false,
    whileSaving,
    onSaved,
    onFailed,
  }: {
    /** Send again although the last one is still on its way. Otherwise a double tap would write a line twice. */
    queue?: boolean;
    /** For useOptimistic: what this changes is shown until the saving has ended. */
    whileSaving?: (form: FormData) => void;
    onSaved?: (form: FormData) => void;
    onFailed?: (form: FormData) => void;
  } = {},
) {
  const [sentByBrowser, formAction] = useActionState(action, initialFormState);
  const [result, setResult] = useState<FormState>();
  const [pending, startTransition] = useTransition();

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); // also keeps React from emptying the form afterwards
    if (pending && !queue) return;
    const form = new FormData(e.currentTarget);
    startTransition(async () => {
      whileSaving?.(form);
      const next = await save(action, initialFormState, form);
      // Together with the new list, so that nothing flickers in between.
      startTransition(() => {
        setResult(next);
        (next.ok ? onSaved : onFailed)?.(form);
      });
    });
  };

  return { state: result ?? sentByBrowser, pending, form: { action: formAction, onSubmit } };
}

/** The first thing that is wrong, for a form with room for one message. */
export const firstError = (state: FormState): string | undefined =>
  state.formError ?? Object.values(state.fieldErrors ?? {})[0];

/** A line that is deleted takes the focus with it, and so does a form that has done its work. Call what this returns
 *  in `onSaved`: once the page shows the change, the focus goes to the first of the two that is still there. */
export function useRefocus(first: React.RefObject<HTMLElement | null>, second?: React.RefObject<HTMLElement | null>) {
  const [times, refocus] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (times > 0) (first.current ?? second?.current)?.focus();
  }, [times, first, second]);
  return refocus;
}
