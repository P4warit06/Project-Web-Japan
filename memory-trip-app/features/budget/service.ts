import "server-only";
import { requireMember } from "@/features/auth/dal";
import { db } from "@/lib/db";
import { getBudgetFor } from "./core";
import type { BudgetDTO } from "./types";

/** Returns null if the trip is missing OR belongs to another couple. Pages should call notFound(). */
export async function getBudget(tripId: string): Promise<BudgetDTO | null> {
  const { coupleSpaceId } = await requireMember();
  return getBudgetFor(db, coupleSpaceId, tripId);
}
