// What the forms in the browser and the Server Actions both need. On its own, because form.ts brings zod along.

/** Hidden field of a form that changes something: what its fields held when it was opened, as JSON. */
export const WAS = "was";
/** The id that a new thing gets, made in the browser (components/ui/use-save.ts). */
export const NEW_ID = "newId";

const MAX_ECHO_LENGTH = 10_000;

/** The text of all fields (files and Next's internal $ACTION_* fields excluded). */
export function textValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !key.startsWith("$ACTION")) out[key] = value;
  }
  return out;
}

/** To fill the form again after an error. */
export function rawFormValues(formData: FormData): Record<string, string> {
  return Object.fromEntries(Object.entries(textValues(formData)).map(([key, value]) => [key, value.slice(0, MAX_ECHO_LENGTH)]));
}

/** Forms send a line break as two signs, a text field holds only one of them. */
const plain = (value: unknown) => (typeof value === "string" ? value.replaceAll("\r\n", "\n") : value);
const isSame = (a: unknown, b: unknown) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));

/** Only what somebody has changed since the form was opened. So two people can work on the same thing: what the
 *  other one has saved meanwhile stays. The fields in `together` mean something only as a group. */
export function onlyChanges<T extends object>(input: T, was: T | undefined, together: (keyof T)[] = []): Partial<T> {
  if (!was) return input;
  const changed = (key: keyof T) => !isSame(input[key], was[key]);
  const keys = (Object.keys(input) as (keyof T)[]).filter(
    (key) => changed(key) || (together.includes(key) && together.some(changed)),
  );
  return Object.fromEntries(keys.map((key) => [key, input[key]])) as Partial<T>;
}

/** Does this form hold something that is not saved yet? */
export function hasUnsaved(form: HTMLFormElement): boolean {
  const now = textValues(new FormData(form));
  if (now[WAS]) {
    const was = JSON.parse(now[WAS]) as Record<string, string>;
    return Object.keys(was).some((key) => !isSame(now[key] ?? "", was[key]));
  }
  // Something new: its name comes first.
  const name = form.querySelector<HTMLInputElement>("input[type=text], input:not([type])");
  return Boolean(name?.value.trim());
}
