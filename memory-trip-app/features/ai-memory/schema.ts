import { z } from "zod";
import { idField, switchField } from "@/features/common/form";

export const memoryPermissionSchema = z.object({ id: idField, on: switchField });
export const memoryUseSchema = z.object({ on: switchField });
