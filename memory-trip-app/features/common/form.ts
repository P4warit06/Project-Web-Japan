// Helpers shared by Server Actions: FormData -> validated data, zod errors -> i18n keys.
// Pure (no server-only) so it can be unit-tested.
import { z } from "zod";
import { cleanText } from "@/lib/clean-text";
import { rawFormValues, textValues } from "./form-values";
import type { FormState } from "./types";

export { rawFormValues };

/** Maps a zod issue to one of the i18n keys "errors.required|tooLong|invalid". */
function issueKey(issue: z.core.$ZodIssue): string {
  if (issue.code === "custom" && issue.message.startsWith("errors.")) {
    return issue.message;
  }
  if (issue.code === "too_big") return "errors.tooLong";
  if (issue.code === "too_small") return "errors.required";
  if ((issue.code === "invalid_type" || issue.code === "invalid_value") && issue.input === undefined) {
    return "errors.required";
  }
  return "errors.invalid";
}

/** `lists`: the fields that can come more than once, such as ticked boxes. The schema gets them as arrays. */
export function parseForm<T>(
  schema: z.ZodType<T>,
  formData: FormData,
  lists: readonly string[] = [],
): { ok: true; data: T } | { ok: false; state: FormState } {
  const result = schema.safeParse({
    ...textValues(formData),
    ...Object.fromEntries(lists.map((name) => [name, formData.getAll(name)])),
  });
  if (result.success) return { ok: true, data: result.data };

  const fieldErrors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const field = String(issue.path[0] ?? "");
    if (field && !(field in fieldErrors)) fieldErrors[field] = issueKey(issue);
  }
  return {
    ok: false,
    state: {
      ok: false,
      values: rawFormValues(formData),
      fieldErrors,
      formError: Object.keys(fieldErrors).length ? undefined : "errors.invalid",
    },
  };
}

// ---- reusable field schemas -------------------------------------------------

export const requiredText = (max: number) => z.string().overwrite(cleanText).trim().min(1).max(max);

/** Optional text; empty string becomes null. */
export const optionalText = (max: number) =>
  z
    .string()
    .overwrite(cleanText)
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export const idField = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);

/** An id, or null for an empty field. For a person, null means both of them. Whether the id belongs to this book is
 *  checked in core.ts. */
export const optionalId = z
  .union([z.literal(""), idField])
  .optional()
  .transform((id) => id || null);

/** What a switch should become, not "the other way round": a double tap then does no harm. */
export const switchField = z.enum(["true", "false"]).transform((v) => v === "true");

/** The id somebody's browser has made for a new thing. Without a usable one, the database makes it. */
export const newIdField = z.uuid().optional().catch(undefined);

/** Reads the hidden field `was` with the rules of the form itself. Unreadable: as if it were not there. */
export const wasField = <T>(form: z.ZodType<T>) =>
  z
    .string()
    .optional()
    .transform((json): T | undefined => {
      try {
        return form.safeParse(JSON.parse(json ?? "")).data;
      } catch {
        return undefined;
      }
    });

/** An id in an address (`?cursor=…`). Anything that cannot be one counts as absent: PostgreSQL refuses some
 *  signs, and that would be an error page. */
export function idInAddress(value: string | string[] | undefined): string | undefined {
  return idField.safeParse(value).data;
}

const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::\d{2})?)?$/;

/** Parses "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm" as a floating time stored as UTC. */
export function parseFloatingDate(value: string): Date | null {
  const m = DATE_TIME.exec(value);
  if (!m) return null;
  const [y, mo, d, h = "0", mi = "0"] = m.slice(1);
  const date = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi));
  const ok =
    date.getUTCFullYear() === +y &&
    date.getUTCMonth() === +mo - 1 &&
    date.getUTCDate() === +d &&
    date.getUTCHours() === +h &&
    date.getUTCMinutes() === +mi;
  return ok ? date : null;
}

/** A day as a date field sends it: "YYYY-MM-DD". It stays text. */
export const requiredDay = z
  .string()
  .trim()
  .min(1)
  .refine((v) => v.length === 10 && parseFloatingDate(v) !== null, "errors.invalid");

/** The same, or empty: null. */
export const optionalDay = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    if (v.length !== 10 || !parseFloatingDate(v)) ctx.addIssue({ code: "custom", message: "errors.invalid" });
    return v;
  });

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** A time as a time field sends it: "HH:mm" -> minutes after midnight. Empty: null. */
export const optionalClock = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const clock = CLOCK.exec(v);
    if (!clock) {
      ctx.addIssue({ code: "custom", message: "errors.invalid" });
      return null;
    }
    return Number(clock[1]) * 60 + Number(clock[2]);
  });

export const requiredDate = z
  .string()
  .trim()
  .min(1)
  .transform((v, ctx) => {
    const date = parseFloatingDate(v);
    if (!date) ctx.addIssue({ code: "custom", message: "errors.invalid" });
    return date as Date;
  });

export const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const date = parseFloatingDate(v);
    if (!date) {
      ctx.addIssue({ code: "custom", message: "errors.invalid" });
      return null;
    }
    return date;
  });

export const optionalNumber = (min: number, max: number) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message: "errors.invalid" });
        return null;
      }
      return n;
    });
