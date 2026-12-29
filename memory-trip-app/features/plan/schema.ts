import { z } from "zod";
import { idField, newIdField, optionalText, parseFloatingDate, requiredText, wasField } from "@/features/common/form";

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

const base = z.object({
  title: requiredText(120),
  note: optionalText(1000),
  /** "YYYY-MM-DD", or empty for "no day yet". Whether the trip has that day is checked in core.ts. */
  day: z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      if (v.length !== 10 || !parseFloatingDate(v)) ctx.addIssue({ code: "custom", message: "errors.invalid" });
      return v;
    }),
  /** "HH:mm" -> minutes after midnight. */
  startsAt: z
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
    }),
  placeId: z
    .union([z.literal(""), idField])
    .optional()
    .transform((v) => v || null),
});

export const createPlanItemSchema = base.extend({ tripId: idField, newId: newIdField });
export const updatePlanItemSchema = base.extend({ id: idField, was: wasField(base) });
export const deleteSchema = z.object({ id: idField });
