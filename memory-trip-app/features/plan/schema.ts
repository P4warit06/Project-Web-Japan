import { z } from "zod";
import { idField, newIdField, optionalClock, optionalDay, optionalId, optionalText, requiredText, wasField } from "@/features/common/form";

const base = z.object({
  title: requiredText(120),
  note: optionalText(1000),
  /** Empty: no day yet. Whether the trip has that day is checked in core.ts. */
  day: optionalDay,
  startsAt: optionalClock,
  placeId: optionalId,
});

export const createPlanItemSchema = base.extend({ tripId: idField, newId: newIdField });
export const updatePlanItemSchema = base.extend({ id: idField, was: wasField(base) });
export const deleteSchema = z.object({ id: idField });
