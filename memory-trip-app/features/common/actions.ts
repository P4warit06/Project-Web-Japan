"use server";
import { refresh } from "next/cache";
import { requireMember } from "@/features/auth/dal";

/** Brings the open page up to date, for example with what the other person has written meanwhile. */
export async function refreshPageAction(): Promise<void> {
  await requireMember();
  refresh();
}
