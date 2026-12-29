import "server-only";
import { requireMember } from "@/features/auth/dal";
import { db } from "@/lib/db";
import { getToday } from "@/lib/today";
import { getDashboardFor } from "./core";
import type { Dashboard } from "./types";

export async function getDashboard(): Promise<Dashboard> {
  const [{ coupleSpaceId }, today] = await Promise.all([requireMember(), getToday()]);
  return getDashboardFor(db, coupleSpaceId, today);
}
