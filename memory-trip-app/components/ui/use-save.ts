"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { useActionState, useEffect, useReducer, useRef, useState, useTransition } from "react";
import { NEW_ID, rawFormValues, textValues } from "@/features/common/form-values";
import { initialFormState, type FormState } from "@/features/common/types";

export type SaveAction<S extends FormState = FormState> = (prev: S, formData: FormData) => Promise<S>;

/** Why no answer came, as the message for the person. */
function reason(err: unknown): string {
  unstable_rethrow(err); // not an error: on to another page, for example the saved trip or the login page
  return unstable_isUnrecognizedActionError(err) ? "errors.newVersion" : "errors.noAnswer";
}

/** Saves a form. When that fails, also without a connection, the form stays as it is, with everything typed in it.
 *  Until JavaScript has loaded, the browser sends the form in its own way. Use it as `<form {...form}>`. */
export function useSave<S extends FormState = FormState>(
  action: SaveAction<S>,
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
    onSaved?: (form: FormData, state: S) => void;
    onFailed?: (form: FormData, state: S) => void;
  } = {},
) {
  const [sentByBrowser, formAction] = useActionState(action, initialFormState as Awaited<S>);
  const [result, setResult] = useState<S>();
  const [pending, startTransition] = useTransition();
  const unanswered = useRef<{ content: string; newId?: string }>(undefined);

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); // also keeps React from emptying the form afterwards
    if (pending && !queue) return;
    const form = new FormData(e.currentTarget);
    // On a train the answer can get lost although the thing itself is saved. The same text sent again gets the same
    // id, so it is not written twice. (Without https a browser has no randomUUID; then the server makes the id.)
    const content = JSON.stringify(textValues(form));
    const newId = unanswered.current?.content === content ? unanswered.current.newId : crypto.randomUUID?.();
    if (newId) form.set(NEW_ID, newId);
    startTransition(async () => {
      whileSaving?.(form);
      const next = await action(initialFormState as S, form).catch((err: unknown) => {
        const formError = reason(err);
        unanswered.current = { content, newId };
        return { ok: false, formError } as S;
      });
      // Together with the new list, so that nothing flickers in between.
      startTransition(() => {
        // With what was sent, or a list would jump back to what was chosen in it before.
        setResult(next.ok ? next : { ...next, values: next.values ?? rawFormValues(form) });
        if (next.ok) onSaved?.(form, next);
        else onFailed?.(form, next);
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
