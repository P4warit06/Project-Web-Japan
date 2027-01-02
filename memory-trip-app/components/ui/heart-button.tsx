"use client";

import { buttonClass } from "./button";
import { HeartIcon } from "./icons";
import { firstError, useSave, type SaveAction } from "./use-save";

/** One's own heart, to give and to take back with one tap. `isOn` changes at the tap, and back if saving fails.
 *  The form needs a field "on" with the value of `next`. */
export function useHeart(setHeart: SaveAction, wasOn: boolean) {
  const { state, pending, form } = useSave(setHeart);
  return { form, isOn: pending !== wasOn, next: String(!wasOn), error: pending ? undefined : firstError(state) };
}

/** `name`: the field with the ids of what gets the heart. `iconOnly`: for the label there is no room. */
export function HeartButton({
  heart: { form, isOn, next },
  name = "id",
  ids,
  label,
  iconOnly = false,
}: {
  heart: ReturnType<typeof useHeart>;
  name?: string;
  ids: string[];
  label: string;
  iconOnly?: boolean;
}) {
  return (
    <form {...form}>
      {ids.map((id) => (
        <input key={id} type="hidden" name={name} value={id} />
      ))}
      <input type="hidden" name="on" value={next} />
      <button type="submit" aria-pressed={isOn} aria-label={iconOnly ? label : undefined} className={buttonClass("secondary", iconOnly ? "min-w-11 !px-2.5" : "")}>
        <HeartIcon className={`h-5 w-5 ${isOn ? "fill-[var(--line)] text-[var(--line)]" : ""}`} />
        {!iconOnly && label}
      </button>
    </form>
  );
}
