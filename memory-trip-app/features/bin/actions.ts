"use server";
import { refresh } from "next/cache";
import { requireMember } from "@/features/auth/dal";
import { parseForm } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { deleteMarkedFilesLater } from "@/features/media/service";
import { db } from "@/lib/db";
import { bringBackFor, deleteForGoodFor, emptyBinFor, getBinEntryFor } from "./core";
import { emptySchema, entrySchema } from "./schema";
import { BIN_PROBLEMS, type BringBackState } from "./types";

// All of these stay on the page, and after a "no" as well it gets what is in the bin now.

/** Field: id, of an entry in the bin. */
export async function bringBackAction(_prev: BringBackState, formData: FormData): Promise<BringBackState> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parseForm(entrySchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id } = parsed.data;
  const back = await getBinEntryFor(db, coupleSpaceId, id);
  const problem = await bringBackFor(db, { coupleSpaceId, userId }, id);
  refresh();
  return problem || !back ? { ok: false, formError: BIN_PROBLEMS[problem ?? "notFound"] } : { ok: true, back };
}

/** Field: id, of an entry in the bin. */
export async function deleteForGoodAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parseForm(entrySchema, formData);
  if (!parsed.ok) return parsed.state;
  const wasThere = await deleteForGoodFor(db, { coupleSpaceId, userId }, parsed.data.id);
  deleteMarkedFilesLater();
  refresh();
  return wasThere ? { ok: true } : { ok: false, formError: BIN_PROBLEMS.notFound };
}

/** Field: until (ISO datetime), when the newest thing was deleted that the page has shown. */
export async function emptyBinAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parseForm(emptySchema, formData);
  if (!parsed.ok) return parsed.state;
  await emptyBinFor(db, { coupleSpaceId, userId }, parsed.data.until);
  deleteMarkedFilesLater();
  refresh();
  return { ok: true };
}
