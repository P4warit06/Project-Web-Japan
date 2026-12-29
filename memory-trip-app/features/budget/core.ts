// Budget data logic (see places/core.ts for the design notes).
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import { onlyChanges } from "@/features/common/form-values";
import {
  BUDGET_CATEGORIES,
  CURRENCIES,
  MAX_BUDGET_ITEMS,
  type BudgetDTO,
  type BudgetItemDTO,
} from "./types";

export type BudgetItemInput = Omit<BudgetItemDTO, "id" | "tripId">;

type BudgetRow = Omit<BudgetItemDTO, "category" | "currency"> & { category: string; currency: string };
const itemSelect = { id: true, tripId: true, name: true, category: true, currency: true, planned: true, spent: true } as const;

/** Only what zod has let through is in the table, so both words are always known ones. */
function toBudgetItemDTO(row: BudgetRow): BudgetItemDTO {
  return {
    ...row,
    category: BUDGET_CATEGORIES.find((known) => known === row.category) ?? "other",
    currency: CURRENCIES.find((known) => known === row.currency) ?? "JPY",
  };
}

/** Null if the trip is not in this couple space. */
export async function getBudgetFor(db: Db, coupleSpaceId: string, tripId: string): Promise<BudgetDTO | null> {
  const trip = await db.trip.findFirst({
    where: { id: tripId, coupleSpaceId },
    select: { satangPer100Yen: true, budget: { select: itemSelect, orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
  });
  return trip && { items: trip.budget.map(toBudgetItemDTO), satangPer100Yen: trip.satangPer100Yen };
}

/** `newId`: see `createPlaceFor`. */
export async function addBudgetItemFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
  input: BudgetItemInput,
  newId?: string,
): Promise<"added" | "notFound" | "full"> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId); // also: two people adding at once cannot both take the last place
    const trip = await tx.trip.findFirst({
      where: { id: tripId, coupleSpaceId },
      select: { _count: { select: { budget: { where: { id: { not: newId } } } } } },
    });
    if (!trip) return "notFound";
    if (trip._count.budget >= MAX_BUDGET_ITEMS) return "full";
    await tx.budgetItem.upsert({
      where: { id: newId ?? "", tripId },
      create: { ...input, id: newId, tripId },
      update: {},
      select: { id: true },
    });
    return "added";
  });
}

/** False if the line is not in this couple space. `was`: see `updatePlaceFor`. */
export async function updateBudgetItemFor(
  db: Db,
  coupleSpaceId: string,
  id: string,
  input: BudgetItemInput,
  was?: BudgetItemInput,
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const item = await tx.budgetItem.findFirst({ where: { id, trip: { coupleSpaceId } }, select: { currency: true } });
    if (!item) return false;
    const { currency, planned, spent } = input;
    // Amounts belong to their currency: a new one next to an old one in another currency would be nonsense.
    const money = item.currency === currency ? {} : { currency, planned, spent };
    await tx.budgetItem.update({ where: { id }, data: { ...onlyChanges(input, was), ...money }, select: { id: true } });
    return true;
  });
}

/** False if the line is not in this couple space. */
export async function deleteBudgetItemFor(db: Db, coupleSpaceId: string, id: string): Promise<boolean> {
  const { count } = await db.budgetItem.deleteMany({ where: { id, trip: { coupleSpaceId } } });
  return count > 0;
}

/** `satangPer100Yen` null: no rate any more. False if the trip is not in this couple space. */
export async function setRateFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
  satangPer100Yen: number | null,
): Promise<boolean> {
  const { count } = await db.trip.updateMany({ where: { id: tripId, coupleSpaceId }, data: { satangPer100Yen } });
  return count > 0;
}
