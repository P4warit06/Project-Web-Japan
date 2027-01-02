import "server-only";
import { requireMember } from "@/features/auth/dal";
import type { Hearts } from "@/features/media/types";
import { db } from "@/lib/db";
import { getToday } from "@/lib/today";
import { getYearBookFor, getYearFor, listYearsFor } from "./core";
import type { YearBook, YearDTO } from "./types";

/** A year without anything in it is empty, never missing. */
export async function getYear(year: number): Promise<YearDTO> {
  const [{ coupleSpaceId }, today] = await Promise.all([requireMember(), getToday()]);
  return getYearFor(db, coupleSpaceId, year, today);
}

/** The years with something in them, the latest first. */
export async function listYears(): Promise<number[]> {
  const [{ coupleSpaceId }, today] = await Promise.all([requireMember(), getToday()]);
  return listYearsFor(db, coupleSpaceId, today);
}

export async function getYearBook(year: number, hearts?: Hearts): Promise<YearBook> {
  const [{ id: userId, coupleSpaceId }, today] = await Promise.all([requireMember(), getToday()]);
  return getYearBookFor(db, { coupleSpaceId, userId }, year, today, hearts);
}
