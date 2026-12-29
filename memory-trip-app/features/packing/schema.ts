import { z } from "zod";
import { idField, newIdField, requiredText, wasField } from "@/features/common/form";
import { splitNames } from "./names";
import { MAX_PACKING_ITEMS, MAX_PACKING_NAME } from "./types";

const names = z
  .string()
  .max(MAX_PACKING_ITEMS * (MAX_PACKING_NAME + 2))
  .transform(splitNames)
  .pipe(z.array(z.string().max(MAX_PACKING_NAME)).min(1).max(MAX_PACKING_ITEMS));

/** Empty: both of them. Whether the person is in the book is checked in core.ts. */
const carrierId = z
  .union([z.literal(""), idField])
  .optional()
  .transform((id) => id || null);

/** What a line should become, not "the other way round": two taps at the same moment then do no harm. */
const packed = z.enum(["true", "false"]).transform((v) => v === "true");

export const addSchema = z.object({ tripId: idField, names, carrierId, newId: newIdField });
export const starterSchema = z.object({ tripId: idField });
export const packedSchema = z.object({ id: idField, packed });
const line = z.object({ name: requiredText(MAX_PACKING_NAME), carrierId });
export const updateSchema = line.extend({ id: idField, was: wasField(line) });
export const deleteSchema = z.object({ id: idField });
