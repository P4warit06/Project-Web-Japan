import { z } from "zod";
import { idField, newIdField, requiredDay, requiredText, wasField } from "@/features/common/form";
import { MAX_LETTER_LENGTH } from "./types";

/** Whether the day can be chosen depends on today, so core.ts checks that. */
const base = z.object({ day: requiredDay, content: requiredText(MAX_LETTER_LENGTH) });

/** `to`: for whom the page said that it is. */
export const createLetterSchema = base.extend({ to: idField, newId: newIdField });
export const updateLetterSchema = base.extend({ id: idField, was: wasField(base) });
export const oneLetterSchema = z.object({ id: idField });
