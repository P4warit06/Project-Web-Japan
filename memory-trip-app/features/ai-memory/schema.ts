import { z } from "zod";
import { idField } from "@/features/common/form";

/** What a switch should become, not "the other way round": a double tap then does no harm. */
const on = z.enum(["true", "false"]).transform((v) => v === "true");

export const memoryPermissionSchema = z.object({ id: idField, on });
export const memoryUseSchema = z.object({ on });
