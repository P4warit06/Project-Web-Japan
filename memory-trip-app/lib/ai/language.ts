import type { Locale } from "@/lib/i18n/config";

/** The language to answer in: the one the person just wrote in, else the app's language. */
export function languageOf(text: string, fallback: Locale): Locale {
  if (/[\u0E00-\u0E7F]/.test(text)) return "th";
  if (/[a-z]/i.test(text)) return "en";
  return fallback;
}
