"use server";
import { refresh } from "next/cache";
import { requireMember } from "@/features/auth/dal";
import { idField, parseForm } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { db } from "@/lib/db";
import { allowMemoryFor, forbidMemoryFor, setMemoryUseFor } from "./core";
import { memoryPermissionSchema, memoryUseSchema } from "./schema";

const ALLOW_ERRORS = { notFound: "errors.notFound", full: "errors.aiMemoryFull" };

/** One memory. Fields: id, on ("true" = the bot may use it). */
export async function setMemoryPermissionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId, id: userId } = await requireMember();
  const parsed = parseForm(memoryPermissionSchema, formData);
  if (!parsed.ok) return { ok: false, formError: "errors.invalid" };
  const owner = { coupleSpaceId, userId };
  const { id, on } = parsed.data;
  if (on) {
    const result = await allowMemoryFor(db, owner, id);
    if (result !== "allowed") return { ok: false, formError: ALLOW_ERRORS[result] };
  } else {
    await forbidMemoryFor(db, owner, id);
  }
  refresh();
  return { ok: true };
}

/** "Remove" in the list on the Settings page. Field: id. */
export async function removeMemoryPermissionAction(formData: FormData): Promise<void> {
  const { coupleSpaceId, id: userId } = await requireMember();
  const id = idField.safeParse(formData.get("id"));
  if (id.success) await forbidMemoryFor(db, { coupleSpaceId, userId }, id.data);
  refresh();
}

/** The main switch. Field: on ("true" = the bot may use the memories that are allowed). */
export async function setMemoryUseAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId, id: userId } = await requireMember();
  const parsed = parseForm(memoryUseSchema, formData);
  if (!parsed.ok) return { ok: false, formError: "errors.invalid" };
  await setMemoryUseFor(db, { coupleSpaceId, userId }, parsed.data.on);
  refresh();
  return { ok: true };
}
