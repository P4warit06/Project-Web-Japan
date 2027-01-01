"use client";

import { useState } from "react";
import type { Person } from "@/features/auth/types";
import { splitNames } from "@/features/packing/names";
import { tryTranslate } from "@/lib/i18n";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { PersonField } from "./person-field";
import { firstError, useSave, type SaveAction } from "@/components/ui/use-save";

const typedIn = (form: FormData) => String(form.get("names") ?? "");

/** The next empty line of the list. It empties itself at once and keeps the focus: type, Enter, type the next. */
export function PackingAdd({
  tripId,
  people,
  action,
  onAdd,
  input,
}: {
  tripId: string;
  people: Person[];
  action: SaveAction;
  /** Shows the new lines at once, until the server has answered. */
  onAdd: (names: string[], carrierId: string | null) => void;
  input: React.RefObject<HTMLInputElement | null>;
}) {
  const t = useT();
  const [draft, setDraft] = useState("");
  const [added, setAdded] = useState("");
  const { state, pending, form } = useSave(action, {
    queue: true,
    whileSaving: (sent) => onAdd(splitNames(typedIn(sent)), String(sent.get("carrierId") ?? "") || null),
    onSaved: (sent) => setAdded(t("packing.added", { names: splitNames(typedIn(sent)).join(", ") })),
    // Give the text back, in front of what has been typed since.
    onFailed: (sent) => setDraft((newer) => [typedIn(sent), newer].filter(Boolean).join(", ")),
  });
  const error = pending ? undefined : firstError(state);

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    input.current?.focus(); // or the keyboard of a phone closes after a tap on the button
    if (splitNames(draft).length === 0) return e.preventDefault();
    form.onSubmit(e);
    setDraft("");
    setAdded("");
  };

  /** A text field drops the line breaks of a pasted list, and all its lines would become one word. */
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text");
    if (!/[\r\n]/.test(text.trim())) return;
    e.preventDefault();
    const { selectionStart, selectionEnd } = e.currentTarget;
    e.currentTarget.setRangeText(splitNames(text).join(", "), selectionStart ?? 0, selectionEnd ?? 0, "end");
    setDraft(e.currentTarget.value);
  };

  return (
    <form action={form.action} onSubmit={onSubmit} className="flex flex-col gap-4">
      <input type="hidden" name="tripId" value={tripId} />
      <div>
        <label htmlFor="names" className="mb-1.5 block font-medium">
          {t("packing.add.field")}
        </label>
        <div className="flex gap-2">
          <input
            ref={input}
            id="names"
            name="names"
            type="text"
            autoComplete="off"
            maxLength={2000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onPaste={onPaste}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "names-error names-hint" : "names-hint"}
            className="control min-w-0"
          />
          <button type="submit" className={buttonClass("primary", "shrink-0")}>
            {t("packing.add.button")}
          </button>
        </div>
        {error && (
          <p id="names-error" role="alert" className="mt-1.5 font-medium text-danger">
            {tryTranslate(t, error)}
          </p>
        )}
        <p id="names-hint" className="mt-1.5 text-[0.9375rem] text-soft">
          {t("packing.add.hint")}
        </p>
        <p role="status" className="sr-only">
          {added}
        </p>
      </div>
      <PersonField name="carrierId" label={t("packing.who")} people={people} />
    </form>
  );
}
