"use client";

import { useEffect, useRef } from "react";
import { tryTranslate } from "@/lib/i18n";
import { WAS } from "@/features/common/form-values";
import type { FormState } from "@/features/common/types";
import { useT } from "@/components/i18n/locale-provider";

type FieldShell = {
  name: string;
  label: string;
  hint?: string;
  optional?: boolean;
  error?: string;
};

/** Behind the name of a field. The space is for two: the line can break there, and a screen reader says two words. */
export function Optional() {
  const t = useT();
  return (
    <>
      {" "}
      <span className="font-normal text-soft">{t("form.optional")}</span>
    </>
  );
}

function Shell({
  name,
  label,
  hint,
  optional,
  error,
  children,
}: FieldShell & { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="font-medium">
        {label}
        {optional && <Optional />}
      </label>
      {hint && (
        <p id={`${name}-hint`} className="text-sm text-soft">
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p id={`${name}-error`} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function describedBy(name: string, hint?: string, error?: string) {
  return [hint ? `${name}-hint` : null, error ? `${name}-error` : null].filter(Boolean).join(" ") || undefined;
}

export function TextField(
  props: FieldShell & {
    defaultValue?: string;
    /** Instead of `defaultValue`, together with `onChange`: the form keeps what is typed itself. */
    value?: string;
    onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
    type?: "text" | "date" | "time" | "datetime-local" | "number";
    min?: string;
    max?: string;
    autoFocus?: boolean;
    maxLength?: number;
    step?: string;
    inputMode?: "decimal" | "text";
    placeholder?: string;
    autoCapitalize?: "characters";
    autoComplete?: string;
    spellCheck?: boolean;
  },
) {
  const { name, label, hint, optional, error, defaultValue, type = "text", ...rest } = props;
  return (
    <Shell name={name} label={label} hint={hint} optional={optional} error={error}>
      <input
        id={name}
        name={name}
        type={type}
        defaultValue={defaultValue}
        className="control"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(name, hint, error)}
        {...rest}
      />
    </Shell>
  );
}

export function TextAreaField(
  props: FieldShell & { defaultValue?: string; rows?: number; maxLength?: number; placeholder?: string },
) {
  const { name, label, hint, optional, error, defaultValue, ...rest } = props;
  return (
    <Shell name={name} label={label} hint={hint} optional={optional} error={error}>
      <textarea
        id={name}
        name={name}
        defaultValue={defaultValue}
        className="control user-text"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(name, hint, error)}
        {...rest}
      />
    </Shell>
  );
}

export type Option = { value: string; label: string };
/** One thing to choose, or some of them under a heading. */
export type Choice = Option | { label: string; options: Option[] };

const optionOf = ({ value, label }: Option) => (
  <option key={value} value={value}>
    {label}
  </option>
);

export function SelectField(props: FieldShell & { defaultValue?: string; options: Choice[]; autoFocus?: boolean }) {
  const { name, label, hint, optional, error, defaultValue, options, autoFocus } = props;
  return (
    <Shell name={name} label={label} hint={hint} optional={optional} error={error}>
      <select
        // React does not follow a new default value of a select, so it gets a new one.
        key={defaultValue}
        id={name}
        name={name}
        defaultValue={defaultValue}
        className="control"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(name, hint, error)}
        autoFocus={autoFocus}
      >
        {options.map((choice) =>
          "options" in choice ? (
            <optgroup key={choice.label} label={choice.label}>
              {choice.options.map(optionOf)}
            </optgroup>
          ) : (
            optionOf(choice)
          ),
        )}
      </select>
    </Shell>
  );
}

/** One of a few things, each a chip to tap on. */
export function ChipField({
  name,
  label,
  hint,
  error,
  options,
  defaultValue,
  value,
  onPick,
}: Omit<FieldShell, "optional"> & {
  options: Option[];
  /** Not one of the options: nothing is chosen yet. */
  defaultValue?: string;
  /** Instead of `defaultValue`, together with `onPick`: the form keeps what is chosen itself. */
  value?: string;
  onPick?: (value: string) => void;
}) {
  const choice = (own: string) =>
    onPick ? { checked: own === value, onChange: () => onPick(own) } : { defaultChecked: own === defaultValue };
  return (
    <fieldset role="radiogroup" aria-invalid={error ? true : undefined} aria-describedby={describedBy(name, hint, error)}>
      <legend className="mb-1.5 font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className="relative max-w-full">
            <input type="radio" name={name} value={option.value} {...choice(option.value)} className="chip-input sr-only" />
            <span className="chip [overflow-wrap:anywhere]">{option.label}</span>
          </label>
        ))}
      </div>
      {hint && (
        <p id={`${name}-hint`} className="mt-1.5 text-[0.9375rem] text-soft">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${name}-error`} className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** <form> wrapper: shows the whole-form error and moves focus to the first invalid field. */
export function FormFrame({
  action,
  onSubmit,
  state,
  was,
  keep,
  unsaved,
  children,
}: {
  action: (formData: FormData) => void;
  onSubmit?: React.FormEventHandler<HTMLFormElement>;
  state: FormState;
  /** For changing something: what the fields hold at first. Only what differs from it is saved (`onlyChanges`). */
  was?: Record<string, string>;
  /** Do not close it while it holds something unsaved (`useOpenForm`), and say so if somebody has tried. */
  keep?: boolean;
  unsaved?: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
  const ref = useRef<HTMLFormElement>(null);
  const hasError = Boolean(state.formError) || Object.keys(state.fieldErrors ?? {}).length > 0;
  useEffect(() => {
    if (!hasError) return;
    // A group of chips cannot have the focus itself, its first chip can.
    ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(fieldset), fieldset[aria-invalid="true"] input')?.focus();
  }, [hasError, state]);
  const message = state.formError ? tryTranslate(t, state.formError) : unsaved && t("form.unsaved");
  return (
    <form ref={ref} action={action} onSubmit={onSubmit} noValidate data-keep={keep} className="flex flex-col gap-5">
      {was && <input type="hidden" name={WAS} value={JSON.stringify(was)} />}
      {message && (
        <p
          role="alert"
          className="rounded-[var(--radius-control)] border border-danger px-4 py-3 font-medium text-danger"
        >
          {message}
        </p>
      )}
      {children}
    </form>
  );
}

/** Translate a field error key from FormState. */
export function useFieldError(state: FormState) {
  const t = useT();
  return (name: string) => tryTranslate(t, state.fieldErrors?.[name]) || undefined;
}
