// On its own because the forms use it too: form.ts would bring zod into the browser.
const MAX_ECHO_LENGTH = 10_000;

/** Raw string values from FormData (files and Next's internal $ACTION_* fields excluded). */
export function rawFormValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !key.startsWith("$ACTION")) {
      out[key] = value.slice(0, MAX_ECHO_LENGTH);
    }
  }
  return out;
}
