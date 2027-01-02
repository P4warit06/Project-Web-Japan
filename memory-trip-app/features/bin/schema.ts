import { z } from "zod";
import { idField } from "@/features/common/form";

export const entrySchema = z.object({ id: idField });
/** When the newest thing was deleted that the page has shown. */
export const emptySchema = z.object({ until: z.iso.datetime().transform((iso) => new Date(iso)) });
