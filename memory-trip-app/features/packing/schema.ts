import { z } from "zod";
import { idField, requiredText } from "@/features/common/form";
import { MAX_PACKING_ITEMS, MAX_PACKING_NAME } from "./types";

/** "Socks, toothbrush" -> two things. Commas of Thai, Japanese and Chinese keyboards count too. */
export function splitNames(text: string): string[] {
  return text.split(/[,，、\r\n]/).map((name) => name.trim()).filter(Boolean);
}

const names = z
  .string()
  .transform(splitNames)
  .pipe(z.array(z.string().max(MAX_PACKING_NAME)).min(1).max(MAX_PACKING_ITEMS));

/** Empty: both of them. Whether the person is in the book is checked in core.ts. */
const carrierId = z
  .union([z.literal(""), idField])
  .optional()
  .transform((id) => id || null);

/** What a line should become, not "the other way round": two taps at the same moment then do no harm. */
const packed = z.enum(["true", "false"]).transform((v) => v === "true");

export const addSchema = z.object({ tripId: idField, names, carrierId });
export const starterSchema = z.object({ tripId: idField });
export const packedSchema = z.object({ id: idField, packed });
export const updateSchema = z.object({ id: idField, name: requiredText(MAX_PACKING_NAME), carrierId });
export const deleteSchema = z.object({ id: idField });
