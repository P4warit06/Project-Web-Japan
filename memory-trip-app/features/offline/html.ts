// The smallest way to write HTML without React: everything that is put into html`…` is text and stays text,
// whatever people have typed. Only what html`…` itself has made goes in as it is.
class Html {
  constructor(readonly text: string) {}
}
export type { Html };

type Value = string | number | null | undefined | false | Html | Html[];

const SIGNS: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function write(value: Value): string {
  if (value === null || value === undefined || value === false) return "";
  if (value instanceof Html) return value.text;
  if (Array.isArray(value)) return value.map(write).join("");
  return String(value).replace(/[&<>"']/g, (sign) => SIGNS[sign]);
}

export function html(parts: TemplateStringsArray, ...values: Value[]): Html {
  return new Html(parts.map((part, i) => part + (i < values.length ? write(values[i]) : "")).join(""));
}
