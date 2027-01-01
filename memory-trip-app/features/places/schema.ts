import { z } from "zod";
import { idField, newIdField, optionalNumber, optionalText, requiredText, wasField } from "@/features/common/form";

/** The fields of the form for places, which is also the form for wishes. */
export const placeFields = z.object({
  name: requiredText(120),
  address: optionalText(300),
  note: optionalText(2000),
  latitude: optionalNumber(-90, 90),
  longitude: optionalNumber(-180, 180),
});

// A coordinate needs both numbers, or neither.
export const bothOrNeither = (v: { latitude: number | null; longitude: number | null }, ctx: z.RefinementCtx) => {
  if ((v.latitude === null) !== (v.longitude === null)) {
    ctx.addIssue({
      code: "custom",
      path: [v.latitude === null ? "latitude" : "longitude"],
      message: "errors.required",
    });
  }
};

export const createPlaceSchema = placeFields.extend({ tripId: idField, newId: newIdField }).superRefine(bothOrNeither);
export const updatePlaceSchema = placeFields.extend({ id: idField, was: wasField(placeFields) }).superRefine(bothOrNeither);
export const deleteSchema = z.object({ id: idField });
