import { z } from "zod";
import { idField, newIdField, optionalClock, optionalDay, optionalText, requiredDay, requiredText, wasField } from "@/features/common/form";
import { whenProblem, type When } from "./days";
import { BOOKING_KINDS } from "./types";

const base = z.object({
  kind: z.enum(BOOKING_KINDS),
  title: requiredText(120),
  day: requiredDay,
  startsAt: optionalClock,
  endDay: optionalDay,
  endsAt: optionalClock,
  number: optionalText(60),
  address: optionalText(300),
  note: optionalText(1000),
});

const possible = (when: When, ctx: z.RefinementCtx) => {
  const problem = whenProblem(when);
  if (problem) ctx.addIssue({ code: "custom", path: [problem.field], message: problem.message });
};

export const createBookingSchema = base.extend({ tripId: idField, newId: newIdField }).superRefine(possible);
export const updateBookingSchema = base.extend({ id: idField, was: wasField(base) }).superRefine(possible);
export const idSchema = z.object({ id: idField });

/** What comes with the picture of a ticket. */
export const ticketFields = z.object({ bookingId: idField });
